import { Input, Label } from "./index";

const meta = { component: Input };
export default meta;
export const Default = {
	render: () => (
		<Label htmlFor="company-name">
			会社名
			<Input id="company-name" defaultValue="勤怠サービス（見本）" />
		</Label>
	),
};
