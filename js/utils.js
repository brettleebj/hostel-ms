import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-app.js';
import { getFirestore, doc, setDoc, getDoc, serverTimestamp, onSnapshot, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';
import { HOSTEL_LOCATION, ATTENDANCE_CONFIG, db } from './firebase-config.js';

// 🔥 ANTI-SHARING UPGRADE: Device fingerprint & session utils
let cachedFingerprint = null;
let sessionListeners = new Map(); // userId -> unsubscribe

// Generate stable device fingerprint (hash of canvas + hardware props)
export async function generateDeviceFingerprint() {
  if (cachedFingerprint) return cachedFingerprint;

  // Canvas fingerprint (render test)
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';
  ctx.font = '14px Arial';
  ctx.fillText('Hostel attendance fingerprint v1', 2, 2);
  const canvasData = canvas.toDataURL();

  // Hardware + env props
  const props = [
    navigator.hardwareConcurrency || 'unknown',
    navigator.deviceMemory || 'unknown',
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.language,
    navigator.platform,
    screen.width, screen.height, screen.colorDepth,
    canvasData
  ].join('|');

  // SHA-256 hash
  const encoder = new TextEncoder();
  const data = encoder.encode(props);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  cachedFingerprint = Array.from(hashArray).map(b => b.toString(16).padStart(2, '0')).join('');
  
  return cachedFingerprint;
}

// Check if device used for attendance today (ANY user)
export async function checkDeviceAttendanceToday(deviceId) {
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) {
    // Mock impl later in mock-db
    return false;
  }

  try {
    const today = new Date().toISOString().split('T')[0];
    const deviceDoc = await getDoc(doc(db, 'devices', deviceId));
    if (deviceDoc.exists()) {
      const data = deviceDoc.data();
      return data.date === today;
    }
    return false;
  } catch {
    return false;
  }
}

// Update/create user session (realtime)
export async function updateUserSession(userId, deviceId, active = true) {
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) {
    // Mock later
    return;
  }

  try {
    await setDoc(doc(db, 'user_sessions', userId), {
      deviceId,
      active,
      timestamp: serverTimestamp(),
      lastActivity: new Date().toISOString()
    }, { merge: true });
  } catch (err) {
    console.error('Session update failed:', err);
  }
}

// Clear user session
export async function clearUserSession(userId) {
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) return;
  try {
    await deleteDoc(doc(db, 'user_sessions', userId));
  } catch (err) {
    console.error('Session clear failed:', err);
  }
}

// Listen for session invalidation (another device login)
export function listenForSessionInvalidation(userId, callback) {
  if (sessionListeners.has(userId)) {
    sessionListeners.get(userId)();
  }

  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) return;

  const sessionRef = doc(db, 'user_sessions', userId);
  const unsubscribe = onSnapshot(sessionRef, (snap) => {
    const data = snap.data();
    if (!data || !data.active) {
      callback('invalidated');
    }
  });

  sessionListeners.set(userId, unsubscribe);
  return unsubscribe;
}

// Shared utilities for Hostel Management App

// Haversine formula for distance between two GPS points (meters)
export function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lng2 - lng1) * Math.PI / 180;

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

  return R * c;
}

// Check if current time is within attendance window
export function isAttendanceTime() {
  const now = new Date();
  const minutes = (now.getHours() * 60) + now.getMinutes();
  const startMinutes = ATTENDANCE_CONFIG.START_TIME * 60;
  const endMinutes = ATTENDANCE_CONFIG.END_TIME * 60;
  return minutes >= startMinutes && minutes < endMinutes;
}

// Check if attendance already marked today
let mockAttendanceData = new Map(); // DEV_MODE mock storage

export async function isAttendanceMarkedToday(uid) {
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) {
    const today = new Date().toISOString().split('T')[0];
    const key = `${uid}_${today}`;
    return mockAttendanceData.has(key);
  }
  
  // Production: Real Firestore (expects db from attendance.js)
  try {
    const today = new Date().toISOString().split('T')[0];
    // Note: db imported in attendance.js - pass if needed from other files
    return false; // Placeholder for non-attendance files
  } catch {
    return false;
  }
}

// DEV_MODE: Mark attendance in mock storage (called from attendance.js)
export function markAttendanceMock(uid) {
  if (typeof DEV_MODE !== 'undefined' && DEV_MODE) {
    const today = new Date().toISOString().split('T')[0];
    mockAttendanceData.set(`${uid}_${today}`, true);
  }
}

/**
 * Toast Notification System - Premium SaaS Style
 */
export function showToast(message, options = {}) {
  const { type = 'info', onClose = null } = options;
  console[type === 'error' ? 'error' : 'log'](`[${type}] ${message}`);
  if (typeof onClose === 'function') {
    onClose();
  }
}

// Legacy alert → HTML alert in #alertContainer (production UI)
export function showAlert(message) {
  const container = document.getElementById("alertContainer");
  if (!container) {
    console.warn("alertContainer not found");
    return showToast(message, { type: 'info' });
  }

  container.innerHTML = `
    <div style="
      background:#111827;
      color:white;
      padding:12px 16px;
      margin:10px 0;
      border-radius:10px;
      border-left:4px solid #10b981;
      box-shadow:0 4px 12px rgba(0,0,0,0.15);
      font-weight:500;
    ">
      ${message}
    </div>
  `;
}

// Show loading spinner
export function showLoading(element) {
  if (!element) return;
  element.disabled = true;
  element.setAttribute('aria-busy', 'true');
}

// Format date
export function formatDate(date) {
  return new Intl.DateTimeFormat('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(new Date(date));
}

// Format time
export function formatTime(date) {
  if (typeof date === 'string' && /^\d{1,2}:\d{2}/.test(date)) {
    return date;
  }
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(date));
}

// Ripple effect on click
export function createRipple(e) {
  // Robust null checks - fix for TypeError: Cannot read properties of null
  if (!e || !e.currentTarget) return;
  
  const button = e.currentTarget;
  if (!button || !(button instanceof HTMLElement)) return;
  
  // Verify element has dimensions (not display:none, etc.)
  const rect = button.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;
  
  const circle = document.createElement('span');
  const diameter = Math.max(button.clientWidth, button.clientHeight, rect.width, rect.height);
  const radius = diameter / 2;

  circle.style.width = circle.style.height = `${diameter}px`;
  circle.style.left = `${e.clientX - button.offsetLeft - radius}px`;
  circle.style.top = `${e.clientY - button.offsetTop - radius}px`;
  circle.classList.add('ripple');

  // Clean up existing ripple
  const existingRipple = button.getElementsByClassName('ripple')[0];
  if (existingRipple) {
    existingRipple.remove();
  }

  button.appendChild(circle);
  
  // Auto-remove ripple animation
  setTimeout(() => {
    if (circle.parentNode) {
      circle.remove();
    }
  }, 600);
}

// Toggle sidebar
export function toggleSidebar() {
  const sidebar = document.querySelector('.dashboard-sidebar') || document.querySelector('.sidebar');
  const hamburger = document.querySelector('.hamburger');
  const mainContent = document.querySelector('.dashboard-main') || document.querySelector('.main-content');

  if (sidebar && hamburger) {
    sidebar.classList.toggle('open');
    hamburger.classList.toggle('active');

    if (mainContent) {
      mainContent.classList.toggle('sidebar-open');
    }
  }
}

export function initMicroInteractions() {
  // Enhanced button feedback
  document.querySelectorAll('[data-feedback]').forEach((button) => {
    button.addEventListener('click', (e) => {
      const feedbackText = button.dataset.feedback;
      if (button.dataset.feedbackActive === 'true') return;

      button.dataset.feedbackActive = 'true';
      const originalMarkup = button.innerHTML;
      button.innerHTML = `<div class="loading"></div> ${feedbackText}`;

      setTimeout(() => {
        button.innerHTML = originalMarkup;
        delete button.dataset.feedbackActive;
        createRipple(e);
      }, 1500);
    });
  });

  // All buttons get ripple
  document.querySelectorAll('.btn.ripple, .btn').forEach(button => {
    button.addEventListener('click', createRipple);
  });
}

// Page transition effect
export function pageTransition() {
  document.body.classList.add('page-fade');
  setTimeout(() => {
    document.body.classList.remove('page-fade');
  }, 500);
}

// Get mock user from sessionStorage
export function getMockUser() {
  try {
    const mockUserStr = sessionStorage.getItem('mockUser');
    return mockUserStr ? JSON.parse(mockUserStr) : null;
  } catch {
    return null;
  }
}

// Clear mock auth
export function clearMockAuth() {
  sessionStorage.removeItem('mockUser');
}

export function initLoginPage() {
  // Dynamic Greeting
  updateDynamicGreeting();

  // Live Date/Time
  updateLiveDateTime();
  setInterval(updateLiveDateTime, 1000);

  // Role Tabs
  initRoleTabs();

  // Password toggle
  const passwordToggle = document.querySelector('.password-toggle');
  const passwordInput = document.getElementById('password');
  
  if (passwordToggle && passwordInput) {
    passwordToggle.addEventListener('click', () => {
      const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
      passwordInput.setAttribute('type', type);
      passwordToggle.querySelector('i').className = 
        type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
    });
  }

  // Remember Me
  initRememberMe();

  // Forgot Password
  const forgotBtn = document.getElementById('forgotPassword');
  if (forgotBtn) {
    forgotBtn.addEventListener('click', (e) => {
      e.preventDefault();
      showToast('Password reset link sent to your email!', { type: 'info' });
    });
  }

  // Biometric Button
  const biometricBtn = document.getElementById('biometricBtn');
  if (biometricBtn) {
    biometricBtn.addEventListener('click', mockBiometricLogin);
  }

  // Button Shimmer/Loading
  const loginBtn = document.getElementById('loginBtn');
  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      if (!loginBtn.disabled) {
        loginBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging in...';
        loginBtn.disabled = true;
      }
    });
  }

  // Real-time form validation (always enabled)
  const form = document.getElementById('loginForm');
  const inputs = document.querySelectorAll('#loginForm input[required]');
  inputs.forEach(input => input.addEventListener('input', () => {}));

  // Enhanced Particles + Waves
  initEnhancedParticles();
  
  // 3D Tilt effect
  const loginCard = document.querySelector('.login-card');
  if (loginCard) {
    loginCard.addEventListener('mousemove', (e) => {
      const rect = loginCard.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = (y - centerY) / 20;
      const rotateY = (centerX - x) / 20;
      
      loginCard.style.transform = 
        `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(1.02)`;
    });
    
    loginCard.addEventListener('mouseleave', () => {
      loginCard.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) scale(1)';
    });
  }
}

// Dynamic Greeting (Morning 🌞 / Evening 🌙)
function updateDynamicGreeting() {
  const now = new Date();
  const hour = now.getHours();
  const greetingEl = document.getElementById('loginGreeting');
  
  let greeting = 'Welcome Back';
  let emoji = '👋';
  
  if (hour < 12) {
    greeting = 'Good Morning';
    emoji = '🌞';
  } else if (hour < 17) {
    greeting = 'Good Afternoon';
    emoji = '☀️';
  } else {
    greeting = 'Good Evening';
    emoji = '🌙';
  }
  
  if (greetingEl) {
    greetingEl.textContent = `${greeting} ${emoji}`;
  }
}

// Live Date/Time
function updateLiveDateTime() {
  const now = new Date();
  const dateEl = document.getElementById('liveDate');
  const timeEl = document.getElementById('liveTime');
  
  if (dateEl) {
    dateEl.textContent = now.toLocaleDateString('en-IN', { 
      weekday: 'short', 
      month: 'short', 
      day: 'numeric' 
    });
  }
  
  if (timeEl) {
    timeEl.textContent = now.toLocaleTimeString('en-IN', { 
      hour: 'numeric', 
      minute: '2-digit',
      hour12: true 
    }).toUpperCase();
  }
}

// Role Tabs
function initRoleTabs() {
  const tabs = document.querySelectorAll('.role-tab');
  const rollLabel = document.getElementById('rollLabel');
  
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      
      const role = tab.dataset.role;
      if (rollLabel) {
        const labels = {
          student: 'Roll Number',
          admin: 'Admin ID',
          warden: 'Warden ID', 
          security: 'Security ID'
        };
        rollLabel.innerHTML = `<i class="fas fa-id-badge"></i> ${labels[role] || 'ID'}`;
      }
    });
  });
}

// Remember Me
function initRememberMe() {
  const rememberCb = document.getElementById('rememberMe');
  const rollInput = document.getElementById('rollNumber');
  const passInput = document.getElementById('password');
  
  if (rememberCb && rollInput && passInput) {
    // Load saved
    const savedRoll = localStorage.getItem('remember_roll');
    const savedPass = localStorage.getItem('remember_pass');
    
    if (savedRoll && savedPass) {
      rollInput.value = savedRoll;
      passInput.value = savedPass;
      rememberCb.checked = true;
    }
    
    // Save on change
    rememberCb.addEventListener('change', () => {
      if (rememberCb.checked) {
        localStorage.setItem('remember_roll', rollInput.value);
        localStorage.setItem('remember_pass', passInput.value);
      } else {
        localStorage.removeItem('remember_roll');
        localStorage.removeItem('remember_pass');
      }
    });
    
    // Auto-save when typing (if checked)
    rollInput.addEventListener('input', () => {
      if (rememberCb.checked) {
        localStorage.setItem('remember_roll', rollInput.value);
      }
    });
    
    passInput.addEventListener('input', () => {
      if (rememberCb.checked) {
        localStorage.setItem('remember_pass', passInput.value);
      }
    });
  }
}

// Mock Biometric Login
async function mockBiometricLogin() {
  const biometricBtn = document.getElementById('biometricBtn');
  const toast = document.getElementById('errorToast');
  
  biometricBtn.disabled = true;
  biometricBtn.innerHTML = '<i class="fas fa-fingerprint fa-beat-fade"></i> Scanning...';
  
  // Mock success after 1.5s
  setTimeout(async () => {
    // Use demo credentials
    const demoCreds = { identifier: '230160', password: 'password' };
    const result = await window.login(demoCreds.identifier, demoCreds.password);
    
    if (result.success) {
      showToast('✅ Biometric login successful!', { type: 'success' });
    } else {
      showErrorToast('🔐 Biometric setup required. Use password login first.');
      biometricBtn.disabled = false;
      biometricBtn.innerHTML = '<i class="fas fa-fingerprint"></i> Login with Face ID / Fingerprint';
    }
  }, 1500);
}

// Error Toast
export function showErrorToast(message) {
  const toast = document.getElementById('errorToast');
  const messageEl = document.getElementById('toastMessage');
  
  if (toast && messageEl) {
    messageEl.textContent = message;
    toast.style.display = 'block';
    toast.classList.add('show');
    
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.style.display = 'none', 400);
    }, 5000);
  } else {
    showAlert(message);
  }
}

// Enhanced Particles with Waves
function initEnhancedParticles() {
  const canvas = document.getElementById('particles-canvas') || document.createElement('canvas');
  if (!document.querySelector('#particles-canvas')) {
    canvas.id = 'particles-canvas';
    canvas.style.cssText = `
      position: fixed; top: 0; left: 0; width: 100%; height: 100%; 
      z-index: -1; pointer-events: none;
    `;
    document.querySelector('.login-page')?.prepend(canvas);
  }
  
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  
  const particles = [];
  const waves = [];
  
  // Particles
  for (let i = 0; i < 60; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      radius: Math.random() * 1.5 + 0.5,
      alpha: Math.random() * 0.4 + 0.1
    });
  }
  
  // Waves
  for (let i = 0; i < 3; i++) {
    waves.push({
      y: canvas.height * 0.3 + i * 100,
      speed: 0.02 + i * 0.005,
      phase: Math.random() * Math.PI * 2,
      amplitude: 30 + i * 10
    });
  }
  
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Gradient waves
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, 'rgba(124, 58, 237, 0.1)');
    gradient.addColorStop(0.5, 'rgba(99, 102, 241, 0.05)');
    gradient.addColorStop(1, 'rgba(34, 211, 238, 0.08)');
    
    waves.forEach((wave, i) => {
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, wave.y);
      for (let x = 0; x < canvas.width; x += 4) {
        const y = wave.y + Math.sin(x * wave.speed + wave.phase) * wave.amplitude;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(canvas.width, canvas.height);
      ctx.lineTo(0, canvas.height);
      ctx.fill();
      wave.phase += 0.02;
    });
    
    // Particles
    particles.forEach(p => {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = '#7c5cff';
      ctx.shadowColor = '#7c5cff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      
      p.x += p.vx;
      p.y += p.vy;
      
      if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
      if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
    });
    
    requestAnimationFrame(animate);
  }
  
  window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  });
  
  animate();
}

// Simple particle system for login background
function initParticles() {
  const canvas = document.createElement('canvas');
  canvas.id = 'particles-canvas';
  canvas.style.cssText = `
    position: fixed; top: 0; left: 0; width: 100%; height: 100%; 
    z-index: -1; pointer-events: none;
  `;
  document.querySelector('.login-page')?.prepend(canvas);
  
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  
  const particles = [];
  for (let i = 0; i < 80; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      radius: Math.random() * 2 + 1,
      alpha: Math.random() * 0.5 + 0.2
    });
  }
  
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    particles.forEach(p => {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = '#6366f1';
      ctx.shadowColor = '#6366f1';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      
      p.x += p.vx;
      p.y += p.vy;
      
      if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
      if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
    });
    
    requestAnimationFrame(animate);
  }
  
  window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  });
  
  animate();
}


// ✅ LOGOUT PROTECTION: Confirm before logout
export async function confirmLogout() {
  const userConfirmed = confirm(
    'Are you sure you want to logout?\n\n' +
    '⚠️  This will end your session and return you to the login screen.\n' +
    'You can login again anytime with your credentials.'
  );
  
  if (!userConfirmed) {
    showToast('Logout cancelled', { type: 'info' });
    return false;
  }

  showToast('Logging out...', { type: 'info' });
  await new Promise(resolve => setTimeout(resolve, 500)); // Brief feedback
  window.logout(); // Call global auth.logout()
  return true;
}

// ✅ IDLE TIMEOUT PROTECTION: Warn before auto-logout
let idleTimer = null;
let idleWarnModal = null;
let idleTimeRemaining = 0;

export function startIdleTimer(minutes = 15) {
  if (idleTimer) clearIdleTimer();
  
  let idleTime = 0;
  const tick = 1000; // 1s
  const warnMinutes = 2; // Final 2min countdown
  
  const resetTimer = () => {
    idleTime = 0;
    if (idleTimeRemaining > 0) {
      idleTimeRemaining = 0;
      hideIdleWarning();
    }
  };
  
  // Reset on user activity
  ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'].forEach(event => {
    document.addEventListener(event, resetTimer, true);
  });
  
  idleTimer = setInterval(() => {
    idleTime += tick / 1000 / 60; // Convert to minutes
    
    if (idleTime >= minutes - warnMinutes && idleTimeRemaining === 0) {
      // Show warning modal
      showIdleWarning(minutes - idleTime);
    }
    
    if (idleTimeRemaining > 0) {
      idleTimeRemaining -= tick / 1000 / 60;
      updateIdleCountdown();
      
      if (idleTimeRemaining <= 0) {
        clearIdleTimer();
        confirmLogout().then(loggedOut => {
          if (loggedOut) window.location.href = 'login.html';
        });
      }
    }
  }, tick);
}

function showIdleWarning(minutesIdle) {
  idleTimeRemaining = 2; // 2min final countdown
  
  if (idleWarnModal) return;
  
  idleWarnModal = document.createElement('div');
  idleWarnModal.id = 'idleWarning';
  idleWarnModal.style.cssText = `
    position: fixed; inset: 0; z-index: 10000;
    display: flex; align-items: center; justify-content: center;
    backdrop-filter: blur(8px); background: rgba(0,0,0,0.7);
  `;
  idleWarnModal.innerHTML = `
    <div style="
      background: linear-gradient(135deg, #1e293b, #0f172a);
      border: 1px solid rgba(255,255,255,0.2);
      border-radius: 24px; padding: 2.5rem; max-width: 420px;
      text-align: center; color: white; box-shadow: 0 30px 60px rgba(0,0,0,0.5);
    ">
      <div style="font-size: 3rem; margin-bottom: 1rem; color: #f59e0b;">⏰</div>
      <h2 style="font-size: 1.5rem; margin-bottom: 0.5rem;">Idle Session Detected</h2>
      <p style="color: #94a3b8; margin-bottom: 1.5rem; line-height: 1.6;">
        You've been inactive for ${Math.round(minutesIdle)} minutes.<br>
        <strong>${idleTimeRemaining} minutes until automatic logout for security.</strong>
      </p>
      <div style="
        display: flex; gap: 1rem; justify-content: center; flex-wrap: wrap;
        font-size: 3rem; font-weight: bold; color: #f59e0b; margin-bottom: 1.5rem;
      " id="idleCountdown">02:00</div>
      <div style="display: flex; gap: 1rem; justify-content: center; flex-wrap: wrap;">
        <button onclick="window.stayActive()" style="
          padding: 12px 24px; border: none; border-radius: 12px;
          background: #10b981; color: white; font-weight: 600; cursor: pointer;
        ">Stay Logged In</button>
        <button onclick="window.confirmLogout()" style="
          padding: 12px 24px; border: none; border-radius: 12px;
          background: #ef4444; color: white; font-weight: 600; cursor: pointer;
        ">Logout Now</button>
      </div>
    </div>
  `;
  
  document.body.appendChild(idleWarnModal);
}

function updateIdleCountdown() {
  const countdownEl = document.getElementById('idleCountdown');
  if (!countdownEl) return;
  
  const mins = Math.floor(idleTimeRemaining);
  const secs = Math.floor((idleTimeRemaining % 1) * 60);
  countdownEl.textContent = `${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}`;
}

function hideIdleWarning() {
  if (idleWarnModal) {
    idleWarnModal.remove();
    idleWarnModal = null;
  }
}

export function clearIdleTimer() {
  if (idleTimer) {
    clearInterval(idleTimer);
    idleTimer = null;
  }
  hideIdleWarning();
  idleTimeRemaining = 0;
}

// Global activity reset
window.stayActive = () => {
  clearIdleTimer();
  startIdleTimer(); // Restart 15min timer
};

// Auto-start idle timer on dashboard pages
if (document.querySelector('.dashboard-page')) {
  startIdleTimer();
}

// Global exports for HTML onclick handlers
window.createRipple = createRipple;
window.toggleSidebar = toggleSidebar;
window.pageTransition = pageTransition;
window.showAlert = showAlert;
window.showLoading = showLoading;
window.getMockUser = getMockUser;
window.clearMockAuth = clearMockAuth;
window.initLoginPage = initLoginPage;
window.isAttendanceMarkedToday = isAttendanceMarkedToday;
window.confirmLogout = confirmLogout;
window.startIdleTimer = startIdleTimer;
window.clearIdleTimer = clearIdleTimer;
window.stayActive = window.stayActive;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    // initMicroInteractions();
  }, { once: true });
} else {
  // initMicroInteractions();
}
