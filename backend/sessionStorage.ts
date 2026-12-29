type DeviceStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const emailKey = 'medifinder.loginEmail';

// Only temporary registration sessions stay in memory. All password logins
// use the same inactivity limit, regardless of the email preference.
export function createSessionStorage(device: DeviceStorage) {
  const memory = new Map<string, string>();
  let persistent = true;
  return {
    setPersistent(value: boolean) {
      persistent = value;
    },
    getLoginEmail() {
      return device.getItem(emailKey);
    },
    saveLoginEmail(email: string, remember: boolean) {
      return remember ? device.setItem(emailKey, email.trim()) : device.removeItem(emailKey);
    },
    async getItem(key: string) {
      return persistent ? device.getItem(key) : memory.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      if (persistent) {
        memory.delete(key);
        await device.setItem(key, value);
      } else {
        memory.set(key, value);
        await device.removeItem(key);
      }
    },
    async removeItem(key: string) {
      memory.delete(key);
      await device.removeItem(key);
    },
  };
}
