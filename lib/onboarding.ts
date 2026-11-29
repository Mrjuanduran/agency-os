export const BUCKET = 'onboarding-docs';
export const DOC_LABEL: Record<string, string> = { license: 'Licencia estatal', coi: 'COI (E&O)', w9: 'W-9', signed_agreement: 'Acuerdo 1099' };
export const STATUS_LABEL: Record<string, string> = {
  in_progress: 'En proceso', ready_for_review: 'Listo para revisión',
  sent_to_fmo: 'Contracting enviado a FMO', appointment_active: 'Appointment activo',
};
export const STATUS_TONE: Record<string, string> = {
  in_progress: 'bg-slate-500/20 text-slate-200', ready_for_review: 'bg-sky-500/15 text-sky-300',
  sent_to_fmo: 'bg-amber-500/15 text-amber-300', appointment_active: 'bg-emerald-500/15 text-emerald-300',
};

export type Progress = {
  course_started?: boolean; simulator_score?: number; state_exam_passed?: boolean; fingerprints_done?: boolean;
  license_uploaded?: boolean; eo_uploaded?: boolean; w9_uploaded?: boolean; agreement_signed?: boolean;
};
export const u2 = (p: Progress = {}) => Number(p.simulator_score ?? 0) >= 80 && !!p.state_exam_passed && !!p.fingerprints_done;
export const hasLicense = (c: { track: string; npn?: string | null; step_progress?: Progress }) =>
  c.track === 'licensed' || (!!c.step_progress?.license_uploaded && !!c.npn);
export const allDone = (p: Progress = {}) => !!(p.license_uploaded && p.eo_uploaded && p.w9_uploaded && p.agreement_signed);
export const editable = (status: string) => status === 'in_progress' || status === 'ready_for_review';
