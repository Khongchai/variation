#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <opus.h>

static unsigned int be32(const unsigned char *p) {
  return ((unsigned int)p[0] << 24) | ((unsigned int)p[1] << 16) | ((unsigned int)p[2] << 8) | p[3];
}

int main(int argc, char **argv) {
  if (argc != 2) return 2;
  FILE *f = fopen(argv[1], "rb");
  if (!f) return 1;
  unsigned char hdr[8], pkt[4000];
  long total = 0, with_lbrr = 0;
  while (fread(hdr, 1, 8, f) == 8) {
    unsigned int len = be32(hdr);
    if (len > sizeof pkt) return 3;
    if (fread(pkt, 1, len, f) != len) break;
    total++;
    if (len > 0 && opus_packet_has_lbrr(pkt, len) == 1) with_lbrr++;
  }
  printf("%s: %ld packets, %ld with LBRR\n", argv[1], total, with_lbrr);
  return 0;
}
