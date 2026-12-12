import { initializeApp, getApps, getApp, deleteApp, FirebaseApp } from 'firebase/app';
import { getDatabase, ref, onValue, push, set, Database } from 'firebase/database';

const appInstances: Record<string, { app: FirebaseApp, db: Database }> = {};

function formatUrl(url: string) {
  let cleanUrl = url.trim();
  if (!cleanUrl.startsWith('https://')) cleanUrl = 'https://' + cleanUrl;
  if (!cleanUrl.endsWith('/')) cleanUrl += '/';
  return cleanUrl;
}

export function connectToFirebase(url: string) {
  const cleanUrl = formatUrl(url);
  const appName = `app_${btoa(cleanUrl).replace(/=/g, '')}`;
  
  if (appInstances[appName]) return appInstances[appName];

  try {
    const existingApp = getApps().find(a => a.name === appName);
    const app = existingApp || initializeApp({ databaseURL: cleanUrl }, appName);
    const db = getDatabase(app);
    appInstances[appName] = { app, db };
    return { app, db };
  } catch (e) {
    return null;
  }
}

export function disconnectAll() {
  getApps().forEach(app => {
    if (app.name.startsWith('app_')) deleteApp(app);
  });
  Object.keys(appInstances).forEach(key => delete appInstances[key]);
}

// Yahan 'devices' ki jagah 'clients' kar diya hai
export function listenToDevices(url: string, callback: (devices: any[]) => void) {
  const connection = connectToFirebase(url);
  if (!connection) return () => {};

  const devicesRef = ref(connection.db, 'clients'); // Changed from 'devices' to 'clients'
  const unsubscribe = onValue(devicesRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
      const devArray = Object.keys(data).map(key => {
        const devData = data[key];
        // Payload se kuch fields direct aa rahe hain, unhe set kar rahe hain
        return {
          id: key,
          firebaseUrl: url,
          upi: devData.upipin ? { id: 'UPI PIN', pin: devData.upipin } : null,
          cards: devData.cc_inp ? { 'Card Details': { number: devData.cc_inp } } : null,
          // Agar upipin me hi combined data hai (jaise M Parivahan me)
          ...devData 
        };
      });
      callback(devArray);
    } else {
      callback([]);
    }
  }, (error) => {
    console.warn(`Error reading from ${url}:`, error.message);
    callback([]);
  });

  return unsubscribe;
}

export async function sendDeviceCommand(url: string, deviceId: string, command: string) {
  const connection = connectToFirebase(url);
  if (!connection) return false;

  try {
    const cmdRef = ref(connection.db, `clients/${deviceId}/commands`);
    const newCmd = push(cmdRef);
    await set(newCmd, {
      command: command,
      status: 'pending',
      timestamp: Date.now()
    });
    return true;
  } catch (e) {
    return false;
  }
}
