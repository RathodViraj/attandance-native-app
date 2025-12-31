/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-ble-peripheral', () => ({
  addService: jest.fn(),
  addCharacteristicToService: jest.fn(),
  setName: jest.fn(),
  start: jest.fn().mockResolvedValue('started'),
  stop: jest.fn(),
}));

jest.mock('react-native-ble-plx', () => {
  return {
    BleManager: jest.fn(() => ({
      startDeviceScan: jest.fn(),
      stopDeviceScan: jest.fn(),
      destroy: jest.fn(),
      connectToDevice: jest.fn().mockResolvedValue({
        discoverAllServicesAndCharacteristics: jest.fn().mockResolvedValue({
          writeCharacteristicWithResponseForService: jest
            .fn()
            .mockResolvedValue(null),
        }),
      }),
    })),
  };
});

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
