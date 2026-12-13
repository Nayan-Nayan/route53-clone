export interface Zone {
  id: number;
  name: string;
  type: string;
  comment: string;
  created_at: string;
  record_count: number;
}

export interface DnsRecord {
  id: number;
  zone_id: number;
  name: string;
  type: string;
  value: string;
  ttl: number;
  routing_policy: string;
  created_at: string;
}

export interface RecordPage {
  items: DnsRecord[];
  total: number;
  page: number;
  page_size: number;
}
