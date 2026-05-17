
import { db, HOSTEL_LOCATION, ATTENDANCE_CONFIG, USE_MOCK_DATA } from "./firebase-config.js";
import { isAttendanceTime, markAttendanceMock, calculateDistance } from "./utils.js";
import { collection, query, where, getDocs, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';

// 🔥 GLOBAL USER HELPER (matches auth.js)
function getCurrentUser() {
  return window.getCurrentUser?.() || null;
}

// ✅ INIT FUNCTION  
window.initAttendance = function () {
  const user = getCurrentUser();
  if (!user) {
    console.warn("No user - waiting for auth...");
    return;
  }
  
  console.log("Attendance initialized for:", user.rollNo);

  const btn = document.getElementById("markAttendanceBtn");
  const statusEl = document.getElementById('attendanceStatus');
  const locationEl = document.getElementById('locationInfo');

  // Live status check
  if (!isAttendanceTime()) {
    statusEl.textContent = 'Outside time window';
    btn.disabled = true;
    return;
  }

  // Check if already marked
  alreadyMarkedToday().then(alreadyMarked => {
    if (alreadyMarked) {
      statusEl.textContent = 'Already marked today';
      btn.innerText = 'Already Marked ✅';
      btn.disabled = true;
    } else {
      statusEl.textContent = 'Ready to mark';
      locationEl.textContent = 'Location will be verified';
    }
  });

  // 🔥 Attach debounced click
  btn.onclick = handleMarkAttendanceClick;
};

// 📍 GET LOCATION
function getLocation() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        let errorMsg;
        switch (err.code) {
          case 1:
            errorMsg = "Location access denied. Enable browser permissions and retry.";
            break;
          case 2:
            errorMsg = "GPS unavailable. Check device location services are ON.";
            break;
          case 3:
            errorMsg = "GPS timeout. Retry or check internet/GPS signal.";
            break;
          default:
            errorMsg = "Location unavailable. Ensure GPS is enabled and permissions granted.";
        }
        reject(new Error(errorMsg));
      },
      { 
        enableHighAccuracy: true,
        timeout: 30000,
        maximumAge: 0 
      }
    );
  });
}

  // Validate GPS position (RELAXED: 100m accuracy + 2 readings)
  async function isValidLocation(pos) {
    const coords = pos.coords;
    const lat = coords.latitude;
    const lng = coords.longitude;
    const accuracy = coords.accuracy;
    
    // Basic validation
    if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) {
      return false;
    }
    
    // Relaxed accuracy check <=100m (indoor friendly)
    if (accuracy > 100) {
      return false;
    }
    
    // Mock detection
    if (coords.hasOwnProperty('mockProvider') && coords.mockProvider) {
      return false;
    }
    
    return true;
  }


// ⚠️ CHECK DUPLICATE
async function alreadyMarkedToday() {
  const user = getCurrentUser();
  if (!user?.uid) {
    throw new Error("User not authenticated");
  }
  
  const today = new Date().toISOString().split("T")[0];

  const q = query(
    collection(db, "attendance"),
    where("userId", "==", user.uid),
    where("date", "==", today)
  );

  const snap = await getDocs(q);
  return !snap.empty;
}

// 🎯 MAIN FUNCTION
// 🎯 MAIN FUNCTION
async function markAttendance() {
  const user = getCurrentUser();
  if (!user?.uid) {
    showAlert("❌ Please login first");
    return;
  }

  const btn = document.getElementById("markAttendanceBtn");

  // 🕐 Time window check
  if (!isAttendanceTime()) {
    showAlert("⏰ Outside attendance window (7-9 PM). Please try later.");
    return;
  }

  console.log("🎯 Attendance start - Mock mode:", USE_MOCK_DATA);

  try {
    console.log("Attendance attempt:", user.rollNo);

    // ⚠️ Already marked - CHECK FIRST (battery optimization)
    btn.innerText = "Checking status...";
    btn.disabled = true;
    
    if (await alreadyMarkedToday()) {
      showAlert("⚠️ Already marked today");
      btn.innerText = "Already Marked ✅";
      return;
    }

    btn.innerText = "Getting live GPS...";

    // 📍 Double GPS check for reliability
    let pos;
    try {
      pos = await getLocation();
      if (!await isValidLocation(pos)) {
        // Retry once with watchPosition for better signal
        pos = await new Promise((resolve, reject) => {
          const watchId = navigator.geolocation.watchPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 5000
          });
          setTimeout(() => {
            navigator.geolocation.clearWatch(watchId);
            reject(new Error('GPS retry timeout'));
          }, 8000);
        });
      }
    } catch (gpsErr) {
      showAlert(`📍 GPS failed: ${gpsErr.message}`);
      btn.disabled = false;
      btn.innerText = "Mark Attendance Now";
      return;
    }

    if (!await isValidLocation(pos)) {
      showAlert("📍 GPS signal too weak (<100m needed). Try open area.");
      btn.disabled = false;
      btn.innerText = "Mark Attendance Now";
      return;
    }

    // 📏 Distance check
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy;
    
    const distance = calculateDistance(
      lat, lng, 
      HOSTEL_LOCATION.lat, HOSTEL_LOCATION.lng
    );

    console.log(`Distance: ${distance.toFixed(2)}m, Accuracy: ${accuracy.toFixed(1)}m`);

    // Update live UI
    document.getElementById('locationInfo').textContent = `${distance.toFixed(0)}m • ${accuracy.toFixed(0)}m accuracy`;
    document.getElementById('attendanceStatus').textContent = 'GPS Valid ✓';

    // ❌ Outside geofence
    if (distance > ATTENDANCE_CONFIG.MAX_DISTANCE) {
      showAlert("You are outside hostel area. Attendance failed.");
      btn.disabled = false;
      btn.innerText = "Mark Attendance Now";
      return;
    }

    // ⚠️ Already marked
    if (await alreadyMarkedToday()) {
      showAlert("⚠️ Already marked today");
      btn.innerText = "Already Marked ✅";
      return;
    }

    if (USE_MOCK_DATA) {
      // Mock mode - use local storage
      markAttendanceMock(user.uid);
      showAlert("✅ Attendance marked (mock mode)");
      btn.innerText = "Done ✅";
      document.getElementById('attendanceStatus').textContent = 'Mock Success ✓';
      return;
    }

    // Real Firestore save - LOCAL TIMEZONE DATE
    const localDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    await addDoc(collection(db, "attendance"), {
      userId: user.uid,
      rollNo: user.rollNo,
      name: user.name,
      latitude: lat,
      longitude: lng,
      distance: Math.round(distance),
      accuracy: Math.round(accuracy),
      date: localDate,
      time: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }),
      status: "present",
      timestamp: serverTimestamp()
    });

    showAlert("✅ Attendance marked successfully!");
    btn.innerText = "Done ✅";
    document.getElementById('attendanceStatus').textContent = 'Attendance Recorded ✓';

  } catch (err) {
    console.error("Attendance error:", err);
    let errorMsg = err.message || "Attendance failed. ";
    
    if (err.message.includes('permission')) {
      errorMsg += "Enable location permission in browser settings.";
    } else if (err.message.includes('timeout') || err.message.includes('signal')) {
      errorMsg += "Retry in open area with good GPS signal.";
    } else {
      errorMsg += "Please try again.";
    }
    
    showAlert(errorMsg);
    btn.disabled = false;
    btn.innerText = "Mark Attendance Now";
    document.getElementById('attendanceStatus').textContent = 'Ready';
  }
}

// 🛡️ Click debounce protection
let isProcessing = false;
function handleMarkAttendanceClick() {
  if (isProcessing) {
    console.log("⏳ Already processing...");
    return;
  }
  isProcessing = true;
  setTimeout(() => { isProcessing = false; }, 2000);
  markAttendance();
}

// Expose main function globally
window.markAttendance = markAttendance;

// 🔔 ALERT
function showAlert(msg) {
  document.getElementById("alertContainer").innerHTML =
    `<div style="color:white;background:#111;padding:10px;border-radius:8px;margin-top:10px;">${msg}</div>`;
}
