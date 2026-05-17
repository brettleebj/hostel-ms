 import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, addDoc } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';
import { app, USE_MOCK_DATA } from './firebase-config.js';
import { clearMockAuth } from './utils.js';

export const auth = getAuth(app);
export const db = getFirestore(app);
let currentUser = null;

async function getUserProfile(uid) {
  try {
    const userDoc = await getDoc(doc(db, 'users', uid));
    if (userDoc.exists()) {
      return userDoc.data();
    }
    return null;
  } catch (error) {
    // Handle specific permission errors gracefully
    if (error.code === 'permission-denied') {
      console.warn('🔒 Profile read permission denied (fallback to cached data)');
    } else {
      console.error('Error getting user profile:', error);
    }
    return null;
  }
}

// Extract fallback profile creation
async function ensureFallbackProfile(uid, email) {
  const rollNo = email.split('@')[0].toUpperCase();
  const fallbackProfile = {
    role: 'student',
    name: rollNo,
    rollNo,
    rollNumber: rollNo
  };
  
  console.log('🔄 Using fallback profile:', fallbackProfile);
  return fallbackProfile;
}

function buildSessionUser(uid, email, profile = {}) {
  return {
    uid,
    email,
    role: profile.role || null,
    name: profile.name || '',
    rollNo: profile.rollNo || profile.rollNumber || '',
    rollNumber: profile.rollNumber || profile.rollNo || '',
    program: profile.program || ''
  };
}

async function trackLogin(user) {
  if (USE_MOCK_DATA || !user?.uid) {
    console.log('⏭️ Mock mode: Skipping login tracking');
    return;
  }

  try {
    await addDoc(collection(db, 'login_activity'), {
      userId: user.uid,
      email: user.email || '',
      role: user.role || 'unknown',
      rollNo: user.rollNo || '',
      name: user.name || '',
      loggedInAt: serverTimestamp()
    });
    console.log('✅ Login tracked');
  } catch (error) {
    if (error.code === 'permission-denied') {
      console.warn('🔒 Login tracking denied (rules)');
    } else {
      console.error('Error tracking login:', error);
    }
  }
}

export function normalizeLoginIdentifier(value) {
  const normalized = String(value || '').trim().toLowerCase();

  if (!normalized) {
    return '';
  }

  if (normalized === 'admin') {
    return 'admin@hostel.com';
  }

  if (normalized.includes('@')) {
    return normalized;
  }

  return `${normalized}@hostel.com`;
}

// Login function
export async function login(identifier, password) {
  try {
    const email = normalizeLoginIdentifier(identifier);
    const loginBtn = document.getElementById('loginBtn');

    if (!email) {
      throw new Error('❌ Please enter your roll number, admin ID, or email.');
    }

    // Reset button UI
    if (loginBtn) {
      loginBtn.disabled = true;
      loginBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Authenticating...';
    }

    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    // Always ensure profile exists (create if missing)
    console.log('👤 Ensuring user profile exists...');
    const uid = userCredential.user.uid;
    const rollNo = email.split('@')[0].toUpperCase();
    
    // Simplified: Rules handle create/merge reliably now
    if (!USE_MOCK_DATA) {
      try {
        await setDoc(doc(db, 'users', uid), {
          uid,
          email: userCredential.user.email || email,
          name: rollNo,
          rollNo,
          rollNumber: rollNo,
          role: 'student',
          createdAt: serverTimestamp()
        }, { merge: true });
        console.log('✅ Profile created/updated');
      } catch (error) {
        console.warn('🔒 Profile write failed:', error.message);
      }
    }
    
    // ⚡ OPTIMIZED: Reduced delay to 2s (dashboards now have extended retry)
    await new Promise(resolve => setTimeout(resolve, 2000));
    const profile = await getUserProfile(uid);
    console.log('📋 Profile fetched/created:', profile);

    // ✅ FORCE ROLE GUARANTEE: Always have role for login flow
    let finalProfile = profile;
    if (!profile || !profile.role) {
      console.log('🔄 Profile incomplete/missing - forcing student role');
      finalProfile = {
        role: 'student',  // 👈 CRITICAL: Guarantee role exists
        name: rollNo,
        rollNo,
        rollNumber: rollNo
      };
    }

    const userRole = finalProfile.role;
    if (!userRole) {
      console.warn('⚠️ No role after fallback. Using "student".');
    }

    currentUser = buildSessionUser(userCredential.user.uid, userCredential.user.email || email, finalProfile);
    await trackLogin(currentUser);
    
    // Reset button
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
    }
    
    console.log('✅ Login complete - returning user:', {
      uid: currentUser.uid,
      email: currentUser.email,
      role: currentUser.role,
      name: currentUser.name
    });
    
    // 👈 FIXED: Return COMPLETE user object for direct redirect
    return { 
      success: true, 
      user: currentUser,
      role: currentUser.role 
    };
  } catch (error) {
    const errorMsg = error.code === 'auth/wrong-password' ? 
      '❌ Invalid Roll Number or Password' : 
      error.message.includes('user-not-found') ? 
      '❌ User not found. Contact admin.' :
      `❌ ${error.message}`;
    
    console.error('Login failed:', error);
    
    // Show toast error
    if (typeof showErrorToast === 'function') {
      showErrorToast(errorMsg);
    }
    
    // Reset button
    const loginBtn = document.getElementById('loginBtn');
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
    }
    
    return { success: false, error: errorMsg };
  }
}


// Register new user (for testing/setup)
export async function register(email, password, name, rollNumber, role = 'student') {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    
    // Save user data to Firestore
    await setDoc(doc(db, 'users', uid), {
      name,
      rollNo: rollNumber,
      rollNumber,
      email,
      role
    }, { merge: true });

    currentUser = buildSessionUser(uid, email, { 
      role, 
      name, 
      rollNo: rollNumber, 
      rollNumber 
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Logout
export async function logout() {
  try {
    clearMockAuth();
    currentUser = null;
    if (auth.currentUser) {
      await signOut(auth);
    }
    window.location.href = 'login.html';
  } catch (error) {
    console.error('Logout error:', error);
  }
}

// Auth state listener - ROBUST VERSION
export function onAuthChange(callback) {
  console.log('🔗 Setting up auth state listener...');
  onAuthStateChanged(auth, async (firebaseUser) => {
    console.log('🔐 Auth state changed:', firebaseUser ? firebaseUser.email : 'null');
    
    if (firebaseUser) {
      let profile = await getUserProfile(firebaseUser.uid);
      
      // CRITICAL: Always ensure profile/role for login flow  
      if (!profile || !profile.role) {
        console.log('⚠️ Profile missing/incomplete, forcing role guarantee');
        
        if (!USE_MOCK_DATA) {
          try {
            const rollNo = firebaseUser.email.split('@')[0].toUpperCase();
            await setDoc(doc(db, 'users', firebaseUser.uid), {
              email: firebaseUser.email,
              name: rollNo,
              rollNo,
              rollNumber: rollNo,
              role: 'student',  // 👈 GUARANTEE
              createdAt: serverTimestamp()
            }, { merge: true });
            profile = await getUserProfile(firebaseUser.uid);
          } catch (error) {
            console.warn('🔒 Profile create failed:', error.message);
          }
        }
        
        // 💪 ULTIMATE FALLBACK: Force role if ALL else fails
        if (!profile?.role) {
          profile = {
            role: 'student',
            name: firebaseUser.email.split('@')[0].toUpperCase(),
            rollNo: firebaseUser.email.split('@')[0].toUpperCase(),
            rollNumber: firebaseUser.email.split('@')[0].toUpperCase()
          };
        }
      }
      
      currentUser = buildSessionUser(firebaseUser.uid, firebaseUser.email, profile);
      console.log('👤 Final user object:', { 
        uid: currentUser.uid, 
        email: currentUser.email, 
        role: currentUser.role,
        rollNo: currentUser.rollNo 
      });
    } else {
      console.log('🚪 User signed out');
      currentUser = null;
    }
    
    callback(currentUser);
  });
}

// Get current user
export function getCurrentUser() {
  return currentUser;
}

// Check if admin
export function isAdmin() {
  return currentUser?.role === 'admin';
}

// Global exports for non-module HTML files (CORS file:// fix)
window.onAuthChange = onAuthChange;
window.getCurrentUser = getCurrentUser;
window.logout = logout;
window.isAdmin = isAdmin;
window.normalizeLoginIdentifier = normalizeLoginIdentifier;
