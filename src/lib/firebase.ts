import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAPcfCV3H8LtGAbd6udhC3Lr3D9UQPoArM',
  authDomain: 'tra-cuu-diem-45a65.firebaseapp.com',
  projectId: 'tra-cuu-diem-45a65',
  storageBucket: 'tra-cuu-diem-45a65.firebasestorage.app',
  messagingSenderId: '73179197255',
  appId: '1:73179197255:web:4fc99c716f0bd7b5e2e662',
  measurementId: 'G-PLFLYSBL59',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
