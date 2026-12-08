/**
 * Starting candidate list: countries commonly reported as having copper and cable theft problems.
 * No scores here — every country starts unscored and earns its rank from evidence.
 */
export const CANDIDATE_COUNTRIES = [
  // Africa
  'ZA', 'NG', 'KE', 'GH', 'ZM', 'ZW', 'BW', 'NA', 'MZ', 'TZ', 'UG', 'EG', 'MA',
  // Americas
  'US', 'CA', 'MX', 'BR', 'CL', 'PE', 'CO', 'AR',
  // Europe
  'GB', 'IE', 'FR', 'DE', 'NL', 'BE', 'ES', 'IT', 'PL', 'RO',
  // Middle East and Asia-Pacific
  'TR', 'SA', 'AE', 'IN', 'PK', 'ID', 'PH', 'MY', 'TH', 'AU', 'NZ',
] as const;
