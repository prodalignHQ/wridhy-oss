# Password-protects the demo statements (password: demo1234)
from pypdf import PdfReader, PdfWriter

for name in ("dec", "nov"):
    writer = PdfWriter()
    writer.append(PdfReader(f"gmail/{name}-plain.pdf"))
    writer.encrypt("demo1234")
    writer.write(f"gmail/{name}.pdf")

# The CDSL statement opens with the holder's PAN
writer = PdfWriter()
writer.append(PdfReader("gmail/cas-plain.pdf"))
writer.encrypt("ABCDE1234F")
writer.write("gmail/cas.pdf")
