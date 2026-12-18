from docx import Document
from reportlab.pdfgen.canvas import Canvas
import textwrap
s=open('dist/text').read()+'\nReferences\nThis part is excluded.'
d=Document()
c=Canvas('dist/example.pdf')
y=750
for line in s.splitlines():
 d.add_paragraph(line)
 for piece in textwrap.wrap(line,78):
  c.drawString(45,y,piece)
  y-=18
c.save()
d.save('dist/example.docx')
