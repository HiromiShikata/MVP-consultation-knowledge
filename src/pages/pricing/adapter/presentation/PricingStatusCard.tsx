import { Alert, SectionCard } from "../../../../components/ui";
import "./pricing.css";

export type PricingStatusCardProps = {
	message: string;
	isError: boolean;
	isLoading?: boolean;
};

export default function PricingStatusCard({
	message,
	isError,
	isLoading = false,
}: PricingStatusCardProps) {
	return (
		<SectionCard title="料金">
			{isLoading && <p role="status">読み込み中</p>}
			{!isLoading &&
				(isError ? <Alert>{message}</Alert> : <p role="status">{message}</p>)}
		</SectionCard>
	);
}
