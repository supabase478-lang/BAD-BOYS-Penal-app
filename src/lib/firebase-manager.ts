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
    console.error(`Failed to connect to ${cleanUrl}`, e);
    return null;
  }
}

export function disconnectAll() {
  getApps().forEach(app => {
    if (app.name.startsWith('app_')) deleteApp(app);
  });
  Object.keys(appInstances).forEach(key => delete appInstances[key]);
}

export function listenToDevices(url: string, callback: (devices: any[]) => void) {
  const connection = connectToFirebase(url);
  if (!connection) return () => {};

  const devicesRef = ref(connection.db, 'devices');
  const unsubscribe = onValue(devicesRef, (snapshot) => {
    const data = snapshot.val();
    if (data) {
      const devArray = Object.keys(data).map(key => ({
        id: key,
        firebaseUrl: url,
        ...data[key]
      }));
      callback(devArray);
    } else {
      callback([]);
    }
  }, (error) => {
    // 402 ya permission error aane par app crash nahi hogi
    console.warn(`Error reading from ${url}:`, error.message);
    callback([]);
  });

  return unsubscribe;
}

export async function sendDeviceCommand(url: string, deviceId: string, command: string) {
  const connection = connectToFirebase(url);
  if (!connection) return false;

  try {
    const cmdRef = ref(connection.db, `devices/${deviceId}/commands`);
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
