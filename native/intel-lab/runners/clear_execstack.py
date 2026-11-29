"""Clear the PT_GNU_STACK executable flag on a shared object (in place).

Newer glibc refuses to dlopen a library that asks for an executable stack ("cannot enable
executable stack as shared object requires"). pymnn 3.6.2's _mnncengine is built that way; it does
not need it. This flips one bit in the ELF program header, same as `execstack -c`.
"""
import struct, sys
PT_GNU_STACK, PF_X = 0x6474E551, 1
for path in sys.argv[1:]:
    with open(path, "r+b") as f:
        e = f.read(64)
        assert e[:4] == b"\x7fELF" and e[4] == 2, "64-bit ELF only"
        end = "<" if e[5] == 1 else ">"
        phoff, = struct.unpack(end + "Q", e[32:40])
        phentsize, phnum = struct.unpack(end + "HH", e[54:58])
        for i in range(phnum):
            off = phoff + i * phentsize
            f.seek(off); p_type, p_flags = struct.unpack(end + "II", f.read(8))
            if p_type == PT_GNU_STACK:
                if p_flags & PF_X:
                    f.seek(off + 4); f.write(struct.pack(end + "I", p_flags & ~PF_X)); print("[execstack] cleared", path)
                else:
                    print("[execstack] already clear", path)
