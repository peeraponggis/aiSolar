# ตรวจสอบ process/ไฟล์แปลกปลอม (ลุงพีสั่ง 18 ธ.ค. 2569)

ตรวจ **2 จังหวะต่อ session: ก่อนเริ่มงาน และจบงาน** โดยรัน `Get-Process` + ตรวจ startup ที่น่าสงสัย — รายงานทันทีถ้าพบ รอลุงพียืนยันก่อน kill เสมอ (ยกเว้น process ที่ AI spawn เองใน session นี้)

## หลักตัดสิน "น่าสงสัย" (อย่างใดอย่างหนึ่ง)
- รันจาก `%TEMP%` / `%LOCALAPPDATA%\Temp` / `C:\Users\Public\` / โฟลเดอร์ random ใน root drive
- ชื่อ executable เป็น random char/ตัวเลข (เช่น `a3f7b.exe`, `update_32.exe`) · ไม่มี digital signature · ไม่ใช่โปรแกรมของลุงพี
- antivirus / optimizer / security tool ที่ไม่ได้ติดตั้งเอง
- network connection ไปยัง IP/domain นอกระบบลุงพี (นอกเหนือ MCP/SSH/GitHub/Supabase)
- script (.ps1/.bat/.vbs/.js) ที่รันนอก `F:\LocalAI`, `C:\LocalAI`, repo ของลุงพี
- bot / AI model / agent ที่ไม่ได้สั่งผ่าน OpenCode

## โปรแกรม/process ที่รู้จัก (ไม่ต้องรายงาน)
Windows: `svchost.exe`, `explorer.exe`, `winlogon.exe`, `csrss.exe`, `lsass.exe`, `dwm.exe`, `RuntimeBroker.exe`
OpenCode/Stack: `opencode.exe`, `node.exe` (ใน session นี้), `python.exe` (MCP), `ssh.exe`, `scp.exe`, `git.exe`, `powershell.exe`, `pwsh.exe`
Browser: `msedge.exe`, `chrome.exe`, `firefox.exe`
ProInventive: `ASC Studio`, `ASC Architect`, `PeeXlorer`
System tools: `Taskmgr.exe`, `mmc.exe`, `SearchHost.exe`, `SearchIndexer.exe`

## ขั้นตอนเมื่อพบสิ่งน่าสงสัย
1. รายงานทันทีในแชท: ชื่อ process · PID · path · CPU/RAM · network connection (ถ้ามี) · เวลาที่เริ่มรัน
2. ห้าม kill เอง (ยกเว้น process ที่ AI spawn เองใน session นี้)
3. รอลุงพีสั่ง kill / ไม่ kill / investigate ต่อ
4. สั่ง kill → `Stop-Process -Id <PID> -Force` แล้วตรวจว่าหายจริง + รายงานผล
5. บันทึกสิ่งที่พบลง `oc-session-memory.md` พร้อม path + hash ของไฟล์ (ถ้า executable)

## รูปแบบรายงาน
```
⚠️ พบ process น่าสงสัย — รอลุงพียืนยันก่อน kill
   เครื่อง: laptop / home
   ชื่อ: <process name>
   PID: <pid>
   Path: <full path>
   รัน: <เวลา>
   Network: <IP:port ถ้ามี>
   เหตุผลน่าสงสัย: <เหตุผล>
   ➡️ สั่ง kill / ไม่ kill / ตรวจเพิ่ม?
```

## ปิด shell ที่ทำงานเสร็จทันที ไม่ต้องรอจบงาน (ลุงพีสั่ง 18 ธ.ค. 2569)
ระหว่างทำงานทุกครั้งที่ background shell/process ทำภารกิจเสร็จแล้วและไม่จำเป็นต้องรันต่อ (เช่น `ssh`/`scp` ที่ได้ผลแล้วหรือแฮงค์ไม่มีประโยชน์, คำสั่งที่ timeout ไปอยู่ background, dev server ที่ทดสอบเสร็จแล้ว) ให้ตรวจสถานะแล้ว **kill ทันทีระหว่างทำงาน** ไม่ปล่อยค้างไปจนจบงาน — ยกเว้น process ที่ต้องรันต่อเนื่องตามหน้าที่ (MCP server, service ตั้งใจให้ทำงานต่อเนื่อง) ให้ระบุไว้ว่าทำไมถึงปล่อยไว้
