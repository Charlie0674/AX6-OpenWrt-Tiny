compile: tide-tcp

tide-tcp: tide-tcp.c
	$(CC) $(CPPFLAGS) $(CFLAGS) -o $@ $< $(LDFLAGS) -lssl -lcrypto

install: compile
	install -d $(DESTDIR)/usr/libexec
	install -m 0755 tide-tcp $(DESTDIR)/usr/libexec/

clean:
	rm -f tide-tcp
