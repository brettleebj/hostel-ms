# Hostel Management System

## 🚀 Quick Start (Fixes CORS Errors)

**The CORS errors occur because modern browsers block ES modules from `file://` protocol.**

### ✅ FINAL CHECKLIST
Do this:
- [ ] **Stop opening via file:/// **
- [ ] **Use Live Server** 
- [ ] **Confirm URL = http://127.0.0.1:5500**
- [ ] **Refresh page**
- [ ] **Try login**

### Option 1: VSCode Live Server (Recommended)
1. Install **Live Server** extension in VSCode
2. Right-click any HTML file → **"Open with Live Server"**
3. App runs on `http://127.0.0.1:5500` ✅

### Option 2: Terminal Server
```bash
# Python 3 (macOS default)
cd "/Users/brettlee/Desktop/hostel-management-app"
python3 -m http.server 8000

# View at http://localhost:8000/login.html
```

### Option 3: Double-click `start-server.command`
This starts the same Python server for you automatically.

## 📱 Features
- ✅ Student Dashboard
- ✅ GPS-based Attendance 
- ✅ Complaint System
- ✅ Outpass Requests
- ✅ Admin Dashboard
- ✅ Firebase Auth + Firestore wiring
- ✅ Login activity tracking
- ✅ Duplicate attendance prevention with deterministic document IDs

## 🔧 Setup Firebase
1. Go to [Firebase Console](https://console.firebase.google.com)
2. Create project → Add Web App
3. Replace `js/firebase-config.js` values
4. Update Firestore Rules (`firestore.rules`)

### Bulk Student Import
1. Put your student list in `data/students.template.json` format
2. Install dependencies:
```bash
npm install
```
3. Download a Firebase service-account JSON key
4. Run:
```bash
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
node scripts/bulk-create-users.js data/students.template.json
```

The script will:
- create/update users in Firebase Authentication
- store student profiles in Firestore `users`
- set `email = rollNo@hostel.com`
- set `password = rollNo` unless you override it in JSON
- set admin custom claims automatically for any record whose `role` is `"admin"`

### Convert extracted student text to JSON
If you OCR or copy text from the PDF first, you can convert it into the bulk-import format with:
```bash
node scripts/parse-students-from-text.js extracted-students.txt data/students.generated.json
```

## 📂 File Structure
```
├── index.html          (Entry point)
├── login.html
├── student-dashboard.html
├── admin-dashboard.html
├── attendance.html
├── complaints.html
├── outpass.html
├── css/style.css
├── js/
│   ├── auth.js
│   ├── utils.js
│   ├── attendance.js
│   ├── complaints.js
│   ├── firebase-config.js
└── firestore.rules
```

## 🔐 Current Behavior
- Students can only read their own profile, attendance, complaints, and outpasses
- Admins can read/manage everything
- Attendance can only be marked once per day per student
- Successful logins are recorded in Firestore `login_activity`

## 🐛 Troubleshooting
- **CORS Error**: Use Live Server / HTTP server
- **Firebase Errors**: Check `firebase-config.js` credentials
- **Attendance GPS**: Enable location permissions
