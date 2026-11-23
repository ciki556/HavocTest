#!/usr/bin/env python3
"""Lossless PNG repack for the rank badges: the same pixels in a smaller file.
The second step after tools/build-rank-badges.swift (see its header):

    python3 -I tools/repack-rank-badges.py /tmp/rank-badges photos/ranks

Decodes each 8-bit RGBA PNG in <in dir>, refilters it (every fixed filter and
two adaptive choices per row), deflates with zlib 9 at every strategy and keeps
the smallest stream. Writes IHDR, sRGB, IDAT and IEND only (the build's eXIf
holds just the colour space and pixel size). Checks every file it writes
decodes to the same pixels, and never changes the input. Standard library only.
"""
import os
import struct
import sys
import zlib

BPP = 4                      # RGBA, 8 bits a channel
GREEDY_WINDOW = 8            # rows of context when picking a row's filter by compressed size
SIGNATURE = b'\x89PNG\r\n\x1a\n'


def read_png(path):
    """Width, height, bytes per pixel and the unfiltered rows of an 8-bit, non-interlaced PNG."""
    data = open(path, 'rb').read()
    if data[:8] != SIGNATURE:
        raise ValueError('not a PNG: ' + path)
    pos, idat = 8, b''
    w = h = bpp = None
    while pos < len(data):
        n, typ = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + n]
        if typ == b'IHDR':
            w, h, depth, ctype, _, _, interlace = struct.unpack('>IIBBBBB', body)
            if depth != 8 or interlace != 0:
                raise ValueError('only 8-bit, non-interlaced PNGs: ' + path)
            bpp = {6: 4, 2: 3, 4: 2, 0: 1}[ctype]
        elif typ == b'IDAT':
            idat += body
        pos += 12 + n
    raw = zlib.decompress(idat)
    stride = w * bpp
    rows, prev, i = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[i]
        line = bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + ((a + b) >> 1)) & 255
            elif f == 4:
                line[x] = (line[x] + paeth(a, b, c)) & 255
        rows.append(bytes(line))
        prev = line
    return w, h, bpp, rows


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else (b if pb <= pc else c)


def filtered(line, prev, f):
    out = bytearray(len(line))
    for x in range(len(line)):
        a = line[x - BPP] if x >= BPP else 0
        b = prev[x]
        c = prev[x - BPP] if x >= BPP else 0
        if f == 0:
            v = line[x]
        elif f == 1:
            v = line[x] - a
        elif f == 2:
            v = line[x] - b
        elif f == 3:
            v = line[x] - ((a + b) >> 1)
        else:
            v = line[x] - paeth(a, b, c)
        out[x] = v & 255
    return bytes(out)


def all_filters(rows):
    """For each row, its five filtered forms."""
    prev = bytes(len(rows[0]))
    out = []
    for row in rows:
        out.append([filtered(row, prev, f) for f in range(5)])
        prev = row
    return out


def stream_fixed(forms, f):
    return b''.join(bytes([f]) + row[f] for row in forms)


def stream_minsum(forms):
    parts = []
    for row in forms:
        f = min(range(5), key=lambda i: sum(v if v < 128 else 256 - v for v in row[i]))
        parts.append(bytes([f]) + row[f])
    return b''.join(parts)


def stream_greedy(forms):
    """Per row, the filter that grows the compressed stream least so far."""
    parts = []
    for row in forms:
        best = None
        for f in range(5):
            size = len(zlib.compress(b''.join(parts[-GREEDY_WINDOW:]) + bytes([f]) + row[f], 9))
            if best is None or size < best[0]:
                best = (size, f)
        parts.append(bytes([best[1]]) + row[best[1]])
    return b''.join(parts)


def deflate_best(raw):
    best = None
    for strategy in (zlib.Z_DEFAULT_STRATEGY, zlib.Z_FILTERED, zlib.Z_RLE):
        for mem in (8, 9):
            c = zlib.compressobj(9, zlib.DEFLATED, 15, mem, strategy)
            data = c.compress(raw) + c.flush()
            if best is None or len(data) < len(best):
                best = data
    return best


def chunk(typ, body):
    return struct.pack('>I', len(body)) + typ + body + struct.pack('>I', zlib.crc32(typ + body) & 0xffffffff)


def repack(src, dst):
    w, h, bpp, rows = read_png(src)
    if bpp != BPP:
        raise ValueError('expected RGBA: ' + src)
    forms = all_filters(rows)
    streams = [stream_fixed(forms, f) for f in range(5)] + [stream_minsum(forms), stream_greedy(forms)]
    idat = min((deflate_best(s) for s in streams), key=len)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    png = SIGNATURE + chunk(b'IHDR', ihdr) + chunk(b'sRGB', b'\x00') + chunk(b'IDAT', idat) + chunk(b'IEND', b'')
    with open(dst, 'wb') as f:
        f.write(png)
    if read_png(dst) != (w, h, bpp, rows):
        raise RuntimeError('pixels changed: ' + src)
    return os.path.getsize(src), os.path.getsize(dst)


def main():
    if len(sys.argv) != 3:
        sys.exit('usage: repack-rank-badges.py <in dir> <out dir>')
    src_dir, out_dir = sys.argv[1], sys.argv[2]
    if os.path.abspath(src_dir) == os.path.abspath(out_dir):
        sys.exit('write to another folder than the input')
    os.makedirs(out_dir, exist_ok=True)
    before = after = 0
    for name in sorted(n for n in os.listdir(src_dir) if n.endswith('.png')):
        a, b = repack(os.path.join(src_dir, name), os.path.join(out_dir, name))
        before += a
        after += b
        print('%-18s %7d -> %7d  (%+.1f%%)' % (name, a, b, (b - a) / a * 100))
    if before:
        print('%-18s %7d -> %7d  (%+.1f%%)' % ('total', before, after, (after - before) / before * 100))


if __name__ == '__main__':
    main()
