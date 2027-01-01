import InAppLink from "../../../../adapter/presentation/InAppLink";
import { Card } from "../../../../components/ui";
import { PERMISSION_LABELS } from "../../../../domain/entity/Permission";

export default function ContractNotActiveNotice({
	canManageContract,
	billingHref,
}: {
	canManageContract: boolean;
	billingHref: string;
}) {
	return (
		<Card>
			<h1>契約が有効ではありません</h1>
			{canManageContract ? (
				<>
					<p>相談と質問は契約が有効になるまで利用できません。</p>
					<InAppLink href={billingHref}>契約と支払い</InAppLink>
				</>
			) : (
				<p>
					「{PERMISSION_LABELS.manageContract}
					」権限のある担当者（Owner）に連絡してください。
				</p>
			)}
		</Card>
	);
}
