export type FilesPayload = { files?: unknown[] };

export type FileMetadata = {
  id: number;
  filename: string;
  filesize: number;
  time: number;
  indexed_time: number;
  owner_user_id: number;
  folder_id: number;
  type: string;
  live_type: string;
  additional: {
    resolution: {
      width: number;
      height: number;
    };
    orientation: number;
    orientation_original: number;
    thumbnail: {
      m: string;
      xl: string;
      preview: string;
      sm: string;
      cache_key: string;
      unit_id: number;
    };
    folder: string;
    address: {
      country: string;
      country_id: string;
      state: string;
      state_id: string;
      county: string;
      county_id: string;
      city: string;
      city_id: string;
      town: string;
      town_id: string;
      district: string;
      district_id: string;
      village: string;
      village_id: string;
      route: string;
      route_id: string;
      landmark: string;
      landmark_id: string;
    };
  };
};
