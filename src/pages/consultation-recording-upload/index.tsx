import UploadView from "./adapter/presentation/UploadView";
import { useUploadRecording } from "./adapter/repository/useUploadRecording";

export default function ConsultationRecordingUploadPage({
	consultationId,
}: {
	consultationId: string;
}) {
	const model = useUploadRecording(consultationId);
	return <UploadView {...model} />;
}
