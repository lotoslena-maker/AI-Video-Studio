/* Generated from project-rules.json. Keep both in sync; tested by the contract suite. */
(function(root){const rules={
  "schema_version": 1,
  "max_json_bytes": 524288,
  "max_scenes": 100,
  "max_title_chars": 120,
  "max_scene_title_chars": 80,
  "max_caption_chars": 500,
  "max_narration_chars": 4000,
  "max_path_chars": 240,
  "min_scene_seconds": 0.1,
  "max_scene_seconds": 120,
  "max_total_seconds": 3600,
  "max_preview_seconds": 120,
  "max_image_pixels": 20000000,
  "probe_timeout_seconds": 15,
  "process_timeout_seconds": 1200,
  "draft_schema_version": 1,
  "diagram_ids": [
    "auto",
    "static",
    "autoencoder",
    "cnn",
    "rnn",
    "transformer",
    "llm",
    "rag",
    "mcp",
    "ai_agents",
    "reinforcement_learning",
    "dqn"
  ],
  "music_styles": [
    "ambient",
    "technology",
    "science",
    "cinematic"
  ],
  "storyboard_ids": [
    "autoencoder_demo"
  ]
};if(typeof module!=="undefined"&&module.exports)module.exports=rules;else root.AVS_RULES=Object.freeze(rules);})(typeof globalThis!=="undefined"?globalThis:this);
