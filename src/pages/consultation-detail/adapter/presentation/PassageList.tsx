import { useState } from "react";
import "./PassageList.css";
import { speakerValueOf } from "../../domain/passageSpeakerValue";
import type {
	PassageItem,
	StaffOption,
} from "../../domain/consultationDetailTypes";
import { Button } from "../../../../components/ui";

export type PassageListProps = {
	passages: PassageItem[];
	canReview: boolean;
	readOnly?: boolean;
	participants: { id: string; displayName: string }[];
	staff: StaffOption[];
	addressees?: StaffOption[];
	selectedPassageId: string | null;
	busy: boolean;
	onSelectPassage: (passageId: string) => void;
	onChangeSpeaker: (passageId: string, value: string) => void;
	onChangeAddressee: (passageId: string, value: string) => void;
	onSaveNote: (passageId: string, note: string) => void;
	textEditable: boolean;
	onSaveText: (passageId: string, text: string) => Promise<boolean>;
	onSelectRange: (
		passageId: string,
		startChar: number,
		endChar: number,
	) => void;
};

function selectionOffsets(container: HTMLElement) {
	const selection = window.getSelection();
	if (selection === null || selection.rangeCount === 0) return null;
	const range = selection.getRangeAt(0);
	if (range.collapsed || !container.contains(range.commonAncestorContainer))
		return null;
	const prefix = document.createRange();
	prefix.selectNodeContents(container);
	prefix.setEnd(range.startContainer, range.startOffset);
	const startChar = prefix.toString().length;
	return { startChar, endChar: startChar + range.toString().length };
}

function PassageTextEditor({
	passageId,
	text,
	busy,
	onSave,
}: {
	passageId: string;
	text: string;
	busy: boolean;
	onSave: (passageId: string, text: string) => Promise<boolean>;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState(text);
	if (!editing)
		return (
			<Button
				type="button"
				variant="secondary"
				disabled={busy}
				onClick={() => {
					setDraft(text);
					setEditing(true);
				}}
			>
				文字を直す
			</Button>
		);
	return (
		<form
			className="passage-text-editor"
			onSubmit={(event) => {
				event.preventDefault();
				void onSave(passageId, draft).then((saved) => {
					if (saved) setEditing(false);
				});
			}}
		>
			<label>
				発言の文字
				<textarea
					maxLength={1000}
					disabled={busy}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
				/>
			</label>
			<div>
				<Button type="submit" disabled={busy || draft.trim().length === 0}>
					保存する
				</Button>
				<Button
					type="button"
					variant="secondary"
					disabled={busy}
					onClick={() => {
						setDraft(text);
						setEditing(false);
					}}
				>
					やめる
				</Button>
			</div>
		</form>
	);
}

function PassageNote({
	passageId,
	note,
	busy,
	onSave,
}: {
	passageId: string;
	note: string | null;
	busy: boolean;
	onSave: (passageId: string, note: string) => void;
}) {
	const [draft, setDraft] = useState(note ?? "");
	return (
		<label>
			注記
			<textarea
				maxLength={500}
				disabled={busy}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={() => {
					if (draft !== (note ?? "")) onSave(passageId, draft);
				}}
			/>
		</label>
	);
}

export default function PassageList({
	passages,
	canReview,
	readOnly = false,
	participants,
	staff,
	addressees = staff,
	selectedPassageId,
	busy,
	onSelectPassage,
	onChangeSpeaker,
	onChangeAddressee,
	onSaveNote,
	textEditable,
	onSaveText,
	onSelectRange,
}: PassageListProps) {
	const editable = canReview && !readOnly;
	if (passages.length === 0) return <p>発言はまだありません</p>;
	return (
		<ol className="passage-list">
			{passages.map((passage) => (
				<li
					key={passage.id}
					className="passage-item"
					aria-current={passage.id === selectedPassageId ? "true" : undefined}
				>
					<div>
						<button
							type="button"
							className="passage-time"
							onClick={() => onSelectPassage(passage.id)}
						>
							<time>{passage.timeLabel}</time>
						</button>{" "}
						{editable ? (
							<select
								aria-label="話者"
								disabled={busy}
								value={speakerValueOf(passage.speaker)}
								onChange={(event) =>
									onChangeSpeaker(passage.id, event.target.value)
								}
							>
								<option value="">未設定</option>
								{participants.map((participant) => (
									<option
										key={participant.id}
										value={`participant:${participant.id}`}
									>
										{participant.displayName}
									</option>
								))}
								{staff.map((user) => (
									<option key={user.id} value={`staff:${user.id}`}>
										{user.name}
									</option>
								))}
							</select>
						) : (
							<span>{passage.speaker?.name ?? "話者未設定"}</span>
						)}
						{editable ? (
							<select
								aria-label="宛先"
								disabled={busy}
								value={passage.addressee?.id ?? ""}
								onChange={(event) =>
									onChangeAddressee(passage.id, event.target.value)
								}
							>
								<option value="">記録なし</option>
								{participants.map((participant) => (
									<option
										key={participant.id}
										value={`participant:${participant.id}`}
									>
										{participant.displayName}
									</option>
								))}
								{addressees.map((user) => (
									<option key={user.id} value={user.id}>
										{user.name}
									</option>
								))}
							</select>
						) : (
							<span>
								宛先: <span>{passage.addressee?.name ?? "記録なし"}</span>
							</span>
						)}
					</div>
					<p
						onMouseUp={(event) => {
							if (window.getSelection()?.isCollapsed ?? true) {
								onSelectPassage(passage.id);
								return;
							}
							if (!editable) return;
							const offsets = selectionOffsets(event.currentTarget);
							if (offsets !== null)
								onSelectRange(passage.id, offsets.startChar, offsets.endChar);
						}}
					>
						{editable && passage.text !== undefined
							? passage.text
							: passage.maskedText}
					</p>
					{editable ? (
						<>
							<PassageNote
								key={`${passage.id}:${passage.expertNote ?? ""}`}
								passageId={passage.id}
								note={passage.expertNote ?? null}
								busy={busy}
								onSave={onSaveNote}
							/>
							{textEditable &&
							passage.id === selectedPassageId &&
							passage.text !== undefined ? (
								<PassageTextEditor
									key={`${passage.id}:${passage.text}`}
									passageId={passage.id}
									text={passage.text}
									busy={busy}
									onSave={onSaveText}
								/>
							) : null}
						</>
					) : canReview && passage.expertNote ? (
						<p className="passage-note">
							<span>注記</span> {passage.expertNote}
						</p>
					) : null}
				</li>
			))}
		</ol>
	);
}
