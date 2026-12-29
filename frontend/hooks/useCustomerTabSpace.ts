import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

export const tabBottom = Platform.OS === 'ios' ? 24 : 48;
export const CustomerTabHeight = createContext(68);

export function useCustomerTabSpace() {
  return tabBottom + useContext(CustomerTabHeight) + 24;
}
