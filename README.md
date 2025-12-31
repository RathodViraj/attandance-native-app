yarn start
yarn android
yarn ios
## BLE Attendance App

React Native app for offline attendance via BLE. Faculty advertises a hidden session code and receives enrollment payloads; students scan and send their info over BLE without seeing the code.

### Features
- Faculty mode: start/stop advertising, auto-generated session code (hidden from students), live log of incoming enrollments.
- Student mode: scan for the faculty beacon and send name/enrollment ID via BLE write.
- UUIDs are fixed in `App.tsx` (`SERVICE_UUID`, `ENROLL_CHAR_UUID`) so both sides interoperate.

### Requirements
- Node 20.19.4+ recommended (the React Native toolchain warns for lower 20.x).
- Android device/emulator with BLE (advertising requires real hardware) or iOS device for peripheral/central roles.
- Enable Bluetooth and grant runtime permissions when prompted.

### Install dependencies
```sh
cd BLEAttendance
npm install
```

### Run Metro
```sh
npm start
```

### Run Android
```sh
npm run android
```

### Run iOS
```sh
cd ios
bundle install      # once
bundle exec pod install
cd ..
npm run ios
```

### Permissions and platform notes
- Android: `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`, and location permissions are declared; the app requests them at runtime. Advertising requires a real device (emulators cannot advertise).
- iOS: Bluetooth usage strings and background modes for central/peripheral roles are set in `ios/BLEAttendance/Info.plist`. A physical device is required for BLE.

### How to use
1) In the app header, choose **Faculty** or **Student**.
2) Faculty: tap **Start Session** to begin advertising. The session code is shown only on this screen. Enrollment writes will appear in the log with device info and payload.
3) Student: tap **Scan** to find the faculty beacon, select it, enter name/enrollment ID, then **Send Enrollment**.

### Notes
- BLE receive events are surfaced via a small patch in `react-native-ble-peripheral` to emit `ble.onWrite` events when students write to the characteristic.
- If you change UUIDs, update both `SERVICE_UUID` and `ENROLL_CHAR_UUID` in `App.tsx`.
