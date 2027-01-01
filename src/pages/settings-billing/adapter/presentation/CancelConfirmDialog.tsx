import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	LabelValueList,
} from "../../../../components/ui";
import InAppLink from "../../../../adapter/presentation/InAppLink";

export default function CancelConfirmDialog({
	open,
	periodEndLabel,
	dataExportHref,
	onConfirm,
	onBack,
}: {
	open: boolean;
	periodEndLabel: string;
	dataExportHref: string;
	onConfirm: () => void;
	onBack: () => void;
}) {
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onBack();
			}}
		>
			<DialogContent>
				<DialogTitle>契約を解約しますか</DialogTitle>
				<DialogDescription>
					解約を申告すると自動更新が止まります。返金はありません。
				</DialogDescription>
				<LabelValueList
					items={[
						{ label: "自動更新", value: "停止" },
						{ label: "使える最後の日", value: periodEndLabel },
						{ label: "データの削除", value: "利用終了の90日後" },
						{
							label: "データの書き出し",
							value: (
								<InAppLink href={dataExportHref}>
									利用終了の日まで書き出せます
								</InAppLink>
							),
						},
					]}
				/>
				<div className="dialog-actions">
					<Button variant="danger-outline" onClick={onConfirm}>
						解約を確定
					</Button>
					<Button variant="secondary" onClick={onBack}>
						戻る
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
