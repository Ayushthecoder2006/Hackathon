import io
import sys
from pypdf import PdfReader
reader = PdfReader(io.BytesIO(sys.stdin.buffer.read()))
if reader.is_encrypted or len(reader.pages) > 30:
    raise ValueError("Use an unencrypted PDF with up to 30 pages")

for page in reader.pages:
    print(page.extract_text() or "")
