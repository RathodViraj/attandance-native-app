import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BleManager, Device } from 'react-native-ble-plx';
import BLEPeripheral from 'react-native-ble-peripheral';
import { decode as base64Decode, encode as base64Encode } from 'base-64';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type Role = 'faculty' | 'student';

const SERVICE_UUID = '7b9e8d1a-3e33-4e1f-9f07-5c0f0e1e8b10';
const ENROLL_CHAR_UUID = 'd8a67194-2c77-45b6-8fde-5b7b5c4b8899';

const bleManager = new BleManager();

const requestBluetoothPermissions = async () => {
  if (Platform.OS !== 'android') {
    return true;
  }

  const permissions = [
    PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
    PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
    PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  ];

  const results = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every(
    permission => results[permission] === PermissionsAndroid.RESULTS.GRANTED,
  );
};

const generateSessionCode = () => Math.floor(100000 + Math.random() * 900000).toString();

const encodePayload = (payload: Record<string, unknown>) =>
  base64Encode(JSON.stringify(payload));

const decodePayload = (bytes: number[]) => {
  try {
    const asString = String.fromCharCode(...bytes);
    return JSON.parse(asString);
  } catch (error) {
    return { raw: bytes };
  }
};

function App() {
  const [role, setRole] = useState<Role>('faculty');
  const [sessionCode, setSessionCode] = useState(generateSessionCode);

  const regenerateCode = () => setSessionCode(generateSessionCode());

  useEffect(() => {
    return () => {
      bleManager.destroy();
      BLEPeripheral.stop();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={styles.title}>BLE Attendance</Text>
          <View style={styles.roleSwitch}>
            <RoleButton
              label="Faculty"
              active={role === 'faculty'}
              onPress={() => setRole('faculty')}
            />
            <RoleButton
              label="Student"
              active={role === 'student'}
              onPress={() => setRole('student')}
            />
          </View>
        </View>

        {role === 'faculty' ? (
          <FacultyView sessionCode={sessionCode} regenerateCode={regenerateCode} />
        ) : (
          <StudentView />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function FacultyView({
  sessionCode,
  regenerateCode,
}: {
  sessionCode: string;
  regenerateCode: () => void;
}) {
  const [advertising, setAdvertising] = useState(false);
  const [logs, setLogs] = useState<
    { id: string; device: string; payload: string; timestamp: number }[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [hasSetup, setHasSetup] = useState(false);
  const writeSubRef = useRef<ReturnType<NativeEventEmitter['addListener']> | undefined>(undefined);

  useEffect(() => {
    const emitter = new NativeEventEmitter(NativeModules.BLEPeripheral);
    writeSubRef.current = emitter.addListener('ble.onWrite', payload => {
      const bytes: number[] = payload?.data || [];
      const decoded = decodePayload(bytes);
      const payloadText =
        typeof decoded === 'object' ? JSON.stringify(decoded) : String(decoded);
      setLogs(prev => [
        {
          id: `${Date.now()}-${prev.length}`,
          device: payload?.device ?? 'unknown',
          payload: payloadText,
          timestamp: Date.now(),
        },
        ...prev,
      ]);
    });

    return () => {
      writeSubRef.current?.remove();
    };
  }, []);

  const startAdvertising = async () => {
    setError(null);
    const granted = await requestBluetoothPermissions();
    if (!granted) {
      setError('Bluetooth permissions are required.');
      return;
    }

    try {
      BLEPeripheral.setName('Attendance Host');
      if (!hasSetup) {
        BLEPeripheral.addService(SERVICE_UUID, true);
        BLEPeripheral.addCharacteristicToService(
          SERVICE_UUID,
          ENROLL_CHAR_UUID,
          16 | 1, // writable + readable permissions
          8, // write property
        );
        setHasSetup(true);
      }
      await BLEPeripheral.start();
      setAdvertising(true);
    } catch (err) {
      setError(String(err));
    }
  };

  const stopAdvertising = () => {
    BLEPeripheral.stop();
    setAdvertising(false);
  };

  const resetSession = () => {
    stopAdvertising();
    regenerateCode();
    setLogs([]);
  };

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.sectionLabel}>Session code (hidden from students)</Text>
      <View style={styles.codeRow}>
        <Text style={styles.codeValue}>{sessionCode}</Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={regenerateCode}>
          <Text style={styles.secondaryButtonText}>New Code</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={advertising ? styles.disabledButton : styles.primaryButton}
          onPress={startAdvertising}
          disabled={advertising}>
          <Text style={styles.primaryButtonText}>
            {advertising ? 'Advertising…' : 'Start Session'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={stopAdvertising}
          disabled={!advertising}>
          <Text style={styles.secondaryButtonText}>Stop</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={resetSession}>
          <Text style={styles.secondaryButtonText}>Reset</Text>
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.logHeader}>
        <Text style={styles.sectionLabel}>Received enrollments</Text>
        <Text style={styles.caption}>{logs.length} total</Text>
      </View>
      {logs.length === 0 ? (
        <Text style={styles.caption}>Waiting for students to connect…</Text>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <View style={styles.logItem}>
              <Text style={styles.logDevice}>{item.device}</Text>
              <Text style={styles.logPayload}>{item.payload}</Text>
              <Text style={styles.logTime}>
                {new Date(item.timestamp).toLocaleTimeString()}
              </Text>
            </View>
          )}
        />
      )}
    </ScrollView>
  );
}

function StudentView() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [scanning, setScanning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    return () => {
      bleManager.stopDeviceScan();
    };
  }, []);

  const startScan = async () => {
    setMessage(null);
    const granted = await requestBluetoothPermissions();
    if (!granted) {
      setMessage('Bluetooth permissions are required.');
      return;
    }
    setDevices([]);
    seen.current = new Set();
    setScanning(true);
    bleManager.startDeviceScan([SERVICE_UUID], null, (error, device) => {
      if (error) {
        setMessage(error.message);
        setScanning(false);
        bleManager.stopDeviceScan();
        return;
      }

      if (!device) {
        return;
      }

      if (!seen.current.has(device.id)) {
        seen.current.add(device.id);
        setDevices(prev => [...prev, device]);
      }
    });

    setTimeout(() => {
      bleManager.stopDeviceScan();
      setScanning(false);
    }, 10000);
  };

  const sendEnrollment = async () => {
    if (!selectedId) {
      setMessage('Select a faculty beacon first.');
      return;
    }
    if (!studentName || !studentId) {
      setMessage('Enter your name and enrollment ID.');
      return;
    }
    setMessage('');
    try {
      const device = await bleManager.connectToDevice(selectedId, { timeout: 8000 });
      const connected = await device.discoverAllServicesAndCharacteristics();
      const payload = encodePayload({
        studentId,
        studentName,
        timestamp: Date.now(),
      });
      await connected.writeCharacteristicWithResponseForService(
        SERVICE_UUID,
        ENROLL_CHAR_UUID,
        payload,
      );
      setMessage('Enrollment sent successfully.');
    } catch (err) {
      setMessage(`Failed to send: ${String(err)}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.sectionLabel}>Find nearby faculty beacons</Text>
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={scanning ? styles.disabledButton : styles.primaryButton}
          onPress={startScan}
          disabled={scanning}>
          <Text style={styles.primaryButtonText}>
            {scanning ? 'Scanning…' : 'Scan'}
          </Text>
        </TouchableOpacity>
      </View>
      {scanning && <ActivityIndicator style={styles.spinner} />}
      {devices.length === 0 ? (
        <Text style={styles.caption}>No beacons detected yet.</Text>
      ) : (
        <FlatList
          data={devices}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={
                selectedId === item.id ? styles.deviceCardActive : styles.deviceCard
              }
              onPress={() => setSelectedId(item.id)}>
              <Text style={styles.deviceName}>{item.name ?? 'Unnamed device'}</Text>
              <Text style={styles.deviceId}>{item.id}</Text>
            </TouchableOpacity>
          )}
        />
      )}

      <Text style={styles.sectionLabel}>Your info</Text>
      <TextInput
        placeholder="Full name"
        value={studentName}
        onChangeText={setStudentName}
        style={styles.input}
      />
      <TextInput
        placeholder="Enrollment ID"
        value={studentId}
        onChangeText={setStudentId}
        style={styles.input}
      />
      <TouchableOpacity style={styles.primaryButton} onPress={sendEnrollment}>
        <Text style={styles.primaryButtonText}>Send Enrollment</Text>
      </TouchableOpacity>

      {message ? <Text style={styles.caption}>{message}</Text> : null}
    </ScrollView>
  );
}

function RoleButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.roleButton, active && styles.roleButtonActive]}
      onPress={onPress}>
      <Text style={[styles.roleButtonText, active && styles.roleButtonTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f7f7f8',
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111',
  },
  roleSwitch: {
    flexDirection: 'row',
    marginTop: 12,
  },
  roleButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#e5e7eb',
    marginRight: 12,
  },
  roleButtonActive: {
    backgroundColor: '#0c6cf2',
  },
  roleButtonText: {
    color: '#111',
    fontWeight: '600',
  },
  roleButtonTextActive: {
    color: '#fff',
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#222',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  codeValue: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginVertical: 8,
  },
  primaryButton: {
    backgroundColor: '#0c6cf2',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginRight: 12,
    marginBottom: 8,
  },
  disabledButton: {
    backgroundColor: '#9cbefc',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginRight: 12,
    marginBottom: 8,
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#eef2f7',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginRight: 12,
    marginBottom: 8,
  },
  secondaryButtonText: {
    color: '#0c6cf2',
    fontWeight: '700',
  },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  caption: {
    color: '#4b5563',
    fontSize: 13,
  },
  logItem: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  logDevice: {
    fontWeight: '700',
    color: '#111',
  },
  logPayload: {
    marginTop: 4,
    color: '#111',
  },
  logTime: {
    marginTop: 2,
    color: '#6b7280',
    fontSize: 12,
  },
  spinner: {
    marginVertical: 8,
  },
  deviceCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  deviceCardActive: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#e0ecff',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#0c6cf2',
  },
  deviceName: {
    fontWeight: '700',
    color: '#111',
  },
  deviceId: {
    color: '#4b5563',
    fontSize: 12,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    fontSize: 16,
  },
  errorText: {
    color: '#b91c1c',
    fontWeight: '600',
  },
});

export default App;
