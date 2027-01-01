import ContractNotActiveNotice from "./ContractNotActiveNotice";

const meta = {
	component: ContractNotActiveNotice,
};
export default meta;
export const WithContractPermission = {
	args: {
		canManageContract: true,
		billingHref: "/t/kakuu/settings/billing",
	},
};
export const WithoutContractPermission = {
	args: {
		canManageContract: false,
		billingHref: "/t/kakuu/settings/billing",
	},
};
