// One TCP connect for the saved HomeProxy endpoint on stdin. No application data.
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <netdb.h>
#include <poll.h>
#include <stdio.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static long long now_ms(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return (long long)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

#include <string.h>
#include <signal.h>
#include <arpa/inet.h>
#include <openssl/ssl.h>
#ifndef TIDE_CA
#define TIDE_CA "/etc/ssl/certs/ca-certificates.crt"
#endif

// Only reach the configured local mixed listener. Never fall back to direct.
static const char *site(const char *key, int *status)
{
	static const struct { const char *key, *host, *path; } sites[] = {
		{"baidu","www.baidu.com","/"}, {"claude","claude.ai","/"},
		{"chatgpt","chatgpt.com","/"}, {"github","github.com","/"},
		{"google","www.google.com","/generate_204"}
	};
	int port, fd, code = 0;
	char buf[4096];
	const char *host = NULL, *path = NULL;
	for (size_t i=0; i<sizeof(sites)/sizeof(*sites); i++)
		if (!strcmp(key,sites[i].key)) {
			host = sites[i].host;
			path = sites[i].path;
		}
	if (!host || scanf("%5d",&port)!=1 || port<1 || port>65535)
		return "config";
	struct sockaddr_in addr = {.sin_family=AF_INET, .sin_port=htons(port),
	                           .sin_addr.s_addr=htonl(INADDR_LOOPBACK)};
	fd = socket(AF_INET, SOCK_STREAM, 0);
	if (fd < 0 || connect(fd,(struct sockaddr *)&addr,sizeof(addr)))
		return "listener";
	int n = snprintf(buf,sizeof(buf),"CONNECT %s:443 HTTP/1.1\r\nHost: %s:443\r\n\r\n",host,host);
	if (write(fd,buf,n)!=n) return "listener";
	size_t used=0;
	do {
		n = read(fd,buf+used,sizeof(buf)-1-used);
		if (n<=0) return "reset";
		buf[used+=n]=0;
	} while (!strstr(buf,"\r\n\r\n"));
	if (sscanf(buf,"HTTP/1.%*d %3d",&code)!=1 || code!=200)
		return "proxy";
	SSL_CTX *ctx = SSL_CTX_new(TLS_client_method());
	if (!ctx || SSL_CTX_load_verify_locations(ctx,TIDE_CA,NULL)!=1)
		return "cert";
	SSL_CTX_set_verify(ctx,SSL_VERIFY_PEER,NULL);
	SSL *ssl = SSL_new(ctx);
	if (!ssl || !SSL_set_fd(ssl,fd) || !SSL_set_tlsext_host_name(ssl,host) || !SSL_set1_host(ssl,host))
		return "tls";
	if (SSL_connect(ssl)!=1)
		return SSL_get_verify_result(ssl)!=X509_V_OK ? "cert" : "tls";
	n = snprintf(buf,sizeof(buf),"GET %s HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n",path,host);
	if (SSL_write(ssl,buf,n)!=n) return "reset";
	used=0;
	do {
		n=SSL_read(ssl,buf+used,sizeof(buf)-1-used);
		if (n<=0) return "reset";
		buf[used+=n]=0;
	} while (!strchr(buf,'\n'));
	if (sscanf(buf,"HTTP/1.%*d %3d",status)!=1 || *status<200 || *status>599)
		return "failed";
	return NULL;
}

int main(int argc, char **argv)
{
	alarm(8);
	if (argc==2) {
		int status;
		signal(SIGPIPE,SIG_IGN);
		const char *error = site(argv[1],&status);
		if (error) puts(error);
		else printf("%d\n",status);
		return 0;
	}
	if (argc!=1) return 1;
	char host[254], port[6];
	struct addrinfo hints = { .ai_socktype = SOCK_STREAM, .ai_flags = AI_NUMERICSERV };
	struct addrinfo *list;
	int error = EHOSTUNREACH;

	if (scanf("%253s %5[0-9]", host, port) != 2)
		return 1;
	if (getaddrinfo(host, port, &hints, &list)) {
		puts("dns");
		return 0;
	}
	for (struct addrinfo *a = list; a; a = a->ai_next) {
		int fd = socket(a->ai_family, SOCK_STREAM | SOCK_NONBLOCK, a->ai_protocol);
		if (fd < 0)
			continue;
		long long start = now_ms();
		error = connect(fd, a->ai_addr, a->ai_addrlen) ? errno : 0;
		if (error == EINPROGRESS) {
			struct pollfd p = { .fd = fd, .events = POLLOUT };
			socklen_t len = sizeof(error);
			int n = poll(&p, 1, 2400);
			if (!n)
				error = ETIMEDOUT;
			else if (n < 0 || getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &len))
				error = errno;
		}
		long long elapsed = now_ms() - start;
		close(fd);
		if (!error) {
			printf("%lld\n", elapsed);
			freeaddrinfo(list);
			return 0;
		}
	}
	freeaddrinfo(list);
	puts(error == ETIMEDOUT ? "timeout" : error == ECONNREFUSED ? "refused" :
	     error == ECONNRESET ? "reset" : "route");
	return 0;
}
