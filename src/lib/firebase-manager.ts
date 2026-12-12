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

export function listenToDevices(url: string, callback: (devices: any[]) => void) {
  const connection = connectToFirebase(url);
  if (!connection) return () => {};

  let clientsData: any[] = [];
  let devicesData: any[] = [];

  // Ek function jo data ko process karega
  const processData = () => {
    // Dono data ko merge karke unique devices banayenge
    const combined = [...clientsData, ...devicesData];
    // Duplicate ID hata denge agar hain toh
    const uniqueMap = new Map();
    combined.forEach(item => {
      if (!uniqueMap.has(item.id)) uniqueMap.set(item.id, item);
    });
    callback(Array.from(uniqueMap.values()));
  };

  // Path 1: clients
  const clientsRef = ref(connection.db, 'clients');
  const unsubClients = onValue(clientsRef, (snapshot) => {
    const data = snapshot.val();
    clientsData = data ? Object.keys(data).map(key => ({ id: key, firebaseUrl: url, ...data[key] })) : [];
    processData();
  }, () => { clientsData = []; processData(); });

  // Path 2: devices
  const devicesRef = ref(connection.db, 'devices');
  const unsubDevices = onValue(devicesRef, (snapshot) => {
    const data = snapshot.val();
    devicesData = data ? Object.keys(data).map(key => ({ id: key, firebaseUrl: url, ...data[key] })) : [];
    processData();
  }, () => { devicesData = []; processData(); });

  // Cleanup function return karna zaroori hai
  return () => {
    unsubClients();
    unsubDevices();
  };
}

export async function sendDeviceCommand(url: string, deviceId: string, command: string) {
  const connection = connectToFirebase(url);
  if (!connection) return false;

  try {
    // Command dono jagah try karega
    const cmdRef1 = ref(connection.db, `clients/${deviceId}/commands`);
    await set(push(cmdRef1), { command, status: 'pending', timestamp: Date.now() });
    
    const cmdRef2 = ref(connection.db, `devices/${deviceId}/commands`);
    await set(push(cmdRef2), { command, status: 'pending', timestamp: Date.now() });
    
    return true;
  } catch (e) {
    return false;
  }
}
