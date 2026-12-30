import RecordingView from "./adapter/presentation/RecordingView";
import { useConsultationRecording } from "./adapter/repository/useConsultationRecording";

export default function ConsultationRecordingPage({
	consultationId,
}: {
	consultationId: string;
}) {
	const model = useConsultationRecording(consultationId);
	return <RecordingView {...model} />;
}
