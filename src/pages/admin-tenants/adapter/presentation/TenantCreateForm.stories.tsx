import type { Meta, StoryObj } from "@storybook/react-vite";
import TenantCreateForm from "./TenantCreateForm";

const meta: Meta<typeof TenantCreateForm> = {
	title: "AdminTenants/TenantCreateForm",
	component: TenantCreateForm,
	args: { busy: false, errorMessage: null, onSubmit: () => undefined },
};

export default meta;

export const Default: StoryObj<typeof TenantCreateForm> = {};
