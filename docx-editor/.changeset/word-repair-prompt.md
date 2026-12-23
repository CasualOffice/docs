---
'@casualoffice/docs': patch
---

Fix saved .docx files that Word opened with an "unreadable content" repair prompt: `docProps/core.xml` dates are now written at whole-second precision (W3CDTF), and the ZIP no longer carries folder entries, which an OPC package must not hold.
