import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';

// Replace these values with your Firebase Console web app config when deploying.
const firebaseConfig = {
  apiKey: "AIzaSyD89j5bjvEAsYpQcdczfWf_ckkUpyYYAg0",
  authDomain: "hostel-ms-ea1f9.firebaseapp.com",
  projectId: "hostel-ms-ea1f9",
  storageBucket: "hostel-ms-ea1f9.firebasestorage.app",
  messagingSenderId: "858082583362",
  appId: "1:858082583362:web:c2fa1b16fa072d90f61edb",
  measurementId: "G-LHE033MFCE"
};

const HOSTEL_LOCATION = {
  lat: 12.117682626324719,
  lng: 79.61432461494181
};

const ATTENDANCE_CONFIG = {
  MAX_DISTANCE: 100, // meters
  START_TIME: 19,   // 7 PM (24hr)
  END_TIME: 23      // 11 PM (24hr)
};

const USE_MOCK_DATA = false;
const DEV_MODE = true;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export { app, firebaseConfig, HOSTEL_LOCATION, ATTENDANCE_CONFIG, USE_MOCK_DATA, DEV_MODE };
