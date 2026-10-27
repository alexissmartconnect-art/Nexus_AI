// Instantané des modèles vidéo OpenRouter (GET /api/v1/videos/models) du 2026-10-27, tarifs en USD.
// Sert de repli hors-ligne ; le serveur le rafraîchit en direct (server/cost/openrouterVideo.ts).
export const OPENROUTER_VIDEO_SNAPSHOT_DATE = '2026-10-27';
export const OPENROUTER_VIDEO_SNAPSHOT: any[] = [
 {
  "id": "x-ai/grok-imagine-video-1.5-lite",
  "name": "SpaceXAI: Grok Imagine Video 1.5 Lite",
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "durations": [
   1,
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": null,
  "skus": {
   "cents_per_image_input": "1",
   "cents_per_video_output_second_480p": "2",
   "cents_per_video_output_second_720p": "3",
   "cents_per_video_output_second_1080p": "14"
  }
 },
 {
  "id": "heygen/heygen-video-1",
  "name": "HeyGen: HeyGen Video",
  "resolutions": [
   "480p",
   "768p",
   "2K"
  ],
  "durations": [
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": false,
  "skus": {
   "duration_seconds_2k": "0.1",
   "duration_seconds_480p": "0.02",
   "duration_seconds_768p": "0.036",
   "reference_input_images": "0.04",
   "reference_duration_seconds_2k": "0.18",
   "reference_duration_seconds_480p": "0.07",
   "reference_duration_seconds_768p": "0.1"
  }
 },
 {
  "id": "minimax/hailuo-3-max",
  "name": "MiniMax: H3 Max",
  "resolutions": [
   "768p",
   "480p"
  ],
  "durations": [
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": false,
  "skus": {
   "duration_seconds": "0.08",
   "duration_seconds_480p": "0.05",
   "duration_seconds_768p": "0.08"
  }
 },
 {
  "id": "alibaba/wan-3.0-prime",
  "name": "Alibaba: Wan 3.0 Prime",
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "durations": [
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15,
   16,
   17,
   18,
   19,
   20,
   21,
   22,
   23,
   24,
   25,
   26,
   27,
   28,
   29,
   30
  ],
  "audio": true,
  "skus": {
   "duration_seconds_480p": "0.068",
   "duration_seconds_720p": "0.14",
   "duration_seconds_1080p": "0.28"
  }
 },
 {
  "id": "alibaba/wan-3.0",
  "name": "Alibaba: Wan 3.0",
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "durations": [
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15,
   16,
   17,
   18,
   19,
   20,
   21,
   22,
   23,
   24,
   25,
   26,
   27,
   28,
   29,
   30
  ],
  "audio": true,
  "skus": {
   "duration_seconds_480p": "0.05",
   "duration_seconds_720p": "0.1",
   "duration_seconds_1080p": "0.2"
  }
 },
 {
  "id": "bytedance/seedance-2.0-mini",
  "name": "ByteDance: Seedance 2.0 Mini",
  "resolutions": [
   "480p",
   "720p"
  ],
  "durations": [
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "video_tokens": "0.0000035",
   "video_tokens_without_audio": "0.0000035",
   "video_tokens_with_video_input": "0.0000021"
  }
 },
 {
  "id": "bytedance/seedance-2.5",
  "name": "ByteDance: Seedance 2.5",
  "resolutions": [
   "480p",
   "720p"
  ],
  "durations": [
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15,
   16,
   17,
   18,
   19,
   20,
   21,
   22,
   23,
   24,
   25,
   26,
   27,
   28,
   29,
   30
  ],
  "audio": true,
  "skus": {
   "video_tokens": "0.0000107",
   "video_tokens_without_audio": "0.0000107",
   "video_tokens_with_video_input": "0.0000064"
  }
 },
 {
  "id": "black-forest-labs/flux-3-video",
  "name": "Black Forest Labs: FLUX 3 Video",
  "resolutions": [
   "720p",
   "1080p",
   "2K",
   "4K"
  ],
  "durations": [
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15,
   16,
   17,
   18,
   19,
   20
  ],
  "audio": true,
  "skus": {
   "cents_per_second_output": "17",
   "cents_per_second_output_2k": "28",
   "cents_per_second_output_4k": "41",
   "cents_per_second_output_720p": "17",
   "cents_per_second_output_1080p": "29",
   "cents_per_second_video_continuation_2k": "31",
   "cents_per_second_video_continuation_4k": "45",
   "cents_per_second_video_continuation_720p": "41",
   "cents_per_second_video_continuation_1080p": "53"
  }
 },
 {
  "id": "minimax/hailuo-3",
  "name": "MiniMax: H3",
  "resolutions": [
   "2K"
  ],
  "durations": [
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "duration_seconds": "0.13",
   "reference_images": "0.04"
  }
 },
 {
  "id": "runway/aleph-2",
  "name": "Runway: Aleph 2.0",
  "resolutions": null,
  "durations": null,
  "audio": false,
  "skus": {
   "cents_per_second_output": "28",
   "minimum_cents_per_generation": "56"
  }
 },
 {
  "id": "runway/gen-4.5",
  "name": "Runway: Gen-4.5",
  "resolutions": [
   "720p"
  ],
  "durations": [
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10
  ],
  "audio": false,
  "skus": {
   "cents_per_second_output": "12"
  }
 },
 {
  "id": "x-ai/grok-imagine-video-1.5",
  "name": "SpaceXAI: Grok Imagine Video 1.5",
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "durations": [
   1,
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": null,
  "skus": {
   "cents_per_image_input": "1",
   "cents_per_video_output_second_480p": "8",
   "cents_per_video_output_second_720p": "14",
   "cents_per_video_output_second_1080p": "25"
  }
 },
 {
  "id": "alibaba/happyhorse-1.1",
  "name": "Alibaba: HappyHorse 1.1",
  "resolutions": [
   "720p",
   "1080p"
  ],
  "durations": [
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": null,
  "skus": {
   "duration_seconds_720p": "0.0988",
   "duration_seconds_1080p": "0.1278"
  }
 },
 {
  "id": "alibaba/happyhorse-1.0",
  "name": "Alibaba: HappyHorse 1.0",
  "resolutions": [
   "720p",
   "1080p"
  ],
  "durations": [
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": null,
  "skus": {
   "duration_seconds_720p": "0.0988",
   "duration_seconds_1080p": "0.1694"
  }
 },
 {
  "id": "x-ai/grok-imagine-video",
  "name": "SpaceXAI: Grok Imagine Video",
  "resolutions": [
   "480p",
   "720p"
  ],
  "durations": [
   1,
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": null,
  "skus": {
   "cents_per_image_input": "0.2",
   "cents_per_video_output_second_480p": "5",
   "cents_per_video_output_second_720p": "7"
  }
 },
 {
  "id": "kwaivgi/kling-v3.0-pro",
  "name": "Kling: Video v3.0 Pro",
  "resolutions": [
   "720p"
  ],
  "durations": [
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "duration_seconds": "0.112",
   "duration_seconds_with_audio": "0.168",
   "text_to_video_duration_seconds_480p": "0.112",
   "text_to_video_duration_seconds_720p": "0.112",
   "image_to_video_duration_seconds_720p": "0.112",
   "text_to_video_duration_seconds_1080p": "0.112",
   "image_to_video_duration_seconds_1080p": "0.112"
  }
 },
 {
  "id": "kwaivgi/kling-v3.0-std",
  "name": "Kling: Video v3.0 Standard",
  "resolutions": [
   "720p"
  ],
  "durations": [
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "duration_seconds": "0.084",
   "duration_seconds_with_audio": "0.126",
   "text_to_video_duration_seconds_480p": "0.084",
   "text_to_video_duration_seconds_720p": "0.084",
   "image_to_video_duration_seconds_720p": "0.084",
   "text_to_video_duration_seconds_1080p": "0.084",
   "image_to_video_duration_seconds_1080p": "0.084"
  }
 },
 {
  "id": "google/veo-3.1-fast",
  "name": "Google: Veo 3.1 Fast",
  "resolutions": [
   "720p",
   "1080p",
   "4K"
  ],
  "durations": [
   4,
   6,
   8
  ],
  "audio": true,
  "skus": {
   "duration_seconds_with_audio": "0.12",
   "duration_seconds_with_audio_4k": "0.30",
   "duration_seconds_without_audio": "0.10",
   "duration_seconds_with_audio_720p": "0.10",
   "duration_seconds_without_audio_4k": "0.25",
   "duration_seconds_without_audio_720p": "0.08"
  }
 },
 {
  "id": "google/veo-3.1-lite",
  "name": "Google: Veo 3.1 Lite",
  "resolutions": [
   "720p",
   "1080p"
  ],
  "durations": [
   4,
   6,
   8
  ],
  "audio": true,
  "skus": {
   "duration_seconds_with_audio": "0.08",
   "duration_seconds_without_audio": "0.05",
   "duration_seconds_with_audio_720p": "0.05",
   "duration_seconds_without_audio_720p": "0.03"
  }
 },
 {
  "id": "kwaivgi/kling-video-o1",
  "name": "Kling: Video O1",
  "resolutions": [
   "720p"
  ],
  "durations": [
   5,
   10
  ],
  "audio": true,
  "skus": {
   "duration_seconds": "0.1120"
  }
 },
 {
  "id": "minimax/hailuo-2.3",
  "name": "MiniMax: Hailuo 2.3",
  "resolutions": [
   "1080p"
  ],
  "durations": [
   6,
   10
  ],
  "audio": false,
  "skus": {
   "duration_seconds": "0.0817"
  }
 },
 {
  "id": "bytedance/seedance-2.0",
  "name": "ByteDance: Seedance 2.0",
  "resolutions": [
   "480p",
   "720p",
   "1080p",
   "4K"
  ],
  "durations": [
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "video_tokens": "0.000007",
   "video_tokens_4k": "0.000004",
   "video_tokens_1080p": "0.0000077",
   "video_tokens_without_audio": "0.000007",
   "video_tokens_with_video_input": "0.0000043",
   "video_tokens_4k_with_video_input": "0.0000024",
   "video_tokens_1080p_with_video_input": "0.0000047"
  }
 },
 {
  "id": "bytedance/seedance-2.0-fast",
  "name": "ByteDance: Seedance 2.0 Fast",
  "resolutions": [
   "480p",
   "720p"
  ],
  "durations": [
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12,
   13,
   14,
   15
  ],
  "audio": true,
  "skus": {
   "video_tokens": "0.0000042",
   "video_tokens_without_audio": "0.0000042",
   "video_tokens_with_video_input": "0.000002475"
  }
 },
 {
  "id": "alibaba/wan-2.7",
  "name": "Alibaba: Wan 2.7",
  "resolutions": [
   "720p",
   "1080p"
  ],
  "durations": [
   2,
   3,
   4,
   5,
   6,
   7,
   8,
   9,
   10
  ],
  "audio": true,
  "skus": {
   "duration_seconds": "0.1"
  }
 },
 {
  "id": "alibaba/wan-2.6",
  "name": "Alibaba: Wan 2.6",
  "resolutions": [
   "720p",
   "1080p"
  ],
  "durations": [
   5,
   10
  ],
  "audio": true,
  "skus": {
   "text_to_video_duration_seconds_480p": "0.04",
   "text_to_video_duration_seconds_720p": "0.08",
   "image_to_video_duration_seconds_720p": "0.10",
   "text_to_video_duration_seconds_1080p": "0.12",
   "image_to_video_duration_seconds_1080p": "0.15"
  }
 },
 {
  "id": "bytedance/seedance-1-5-pro",
  "name": "ByteDance: Seedance 1.5 Pro",
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "durations": [
   4,
   5,
   6,
   7,
   8,
   9,
   10,
   11,
   12
  ],
  "audio": true,
  "skus": {
   "video_tokens": "0.0000024",
   "video_tokens_without_audio": "0.0000012"
  }
 },
 {
  "id": "google/veo-3.1",
  "name": "Google: Veo 3.1",
  "resolutions": [
   "720p",
   "1080p",
   "4K"
  ],
  "durations": [
   4,
   6,
   8
  ],
  "audio": true,
  "skus": {
   "duration_seconds_with_audio": "0.40",
   "duration_seconds_with_audio_4k": "0.60",
   "duration_seconds_without_audio": "0.20",
   "duration_seconds_without_audio_4k": "0.40"
  }
 }
];
