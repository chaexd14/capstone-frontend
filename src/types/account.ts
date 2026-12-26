import type { ResumeProcessingStatus } from "./application";

export interface AccountIdentity {
  id?: number | string;
  supabase_id?: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  name: string;
  role: string;
  company_name?: string | null;
}

export interface AccountIdentityResponse {
  authenticated: true;
  user: AccountIdentity;
}

export interface ApplicantProfileResume {
  id: number;
  label: string;
  display_label: string;
  is_default: boolean;
  original_filename: string;
  file_type: string;
  file_size: number;
  processing_status: ResumeProcessingStatus;
  scan_passed: boolean;
  extracted_skills_count: number;
  uploaded_at: string;
  processed_at?: string | null;
  updated_at: string;
}

export interface ApplicantProfileResumeListResponse {
  results: ApplicantProfileResume[];
  count: number;
  max_resumes: number;
  remaining_slots: number;
}
