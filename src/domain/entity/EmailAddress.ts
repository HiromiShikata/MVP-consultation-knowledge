const EMAIL_ADDRESS_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmailAddressFormat = (value: string): boolean =>
	EMAIL_ADDRESS_FORMAT.test(value);
