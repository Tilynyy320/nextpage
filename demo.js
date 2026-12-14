/* All demo conversations below are synthetic. No personal chat data. */
globalThis.NEXTPAGE_DEMO = [
  {
    "id": "synthetic-garden-guide",
    "title": "虚构示例：植物园语音导览",
    "current_node": "garden-user-confirmed",
    "mapping": {
      "garden-root": {
        "id": "garden-root",
        "parent": null,
        "children": [
          "garden-user-start"
        ],
        "message": null
      },
      "garden-user-start": {
        "id": "garden-user-start",
        "parent": "garden-root",
        "children": [
          "garden-assistant-plan",
          "garden-assistant-alternative"
        ],
        "message": {
          "id": "garden-user-start",
          "author": {
            "role": "user"
          },
          "create_time": 1767225600,
          "content": {
            "content_type": "text",
            "parts": [
              "这是完全虚构的演示。我要做一份植物园语音导览，先覆盖温室和蕨类区。游客应该能在没有网络时查看文字。"
            ]
          }
        }
      },
      "garden-assistant-plan": {
        "id": "garden-assistant-plan",
        "parent": "garden-user-start",
        "children": [
          "garden-user-map"
        ],
        "message": {
          "id": "garden-assistant-plan",
          "author": {
            "role": "assistant"
          },
          "create_time": 1767225660,
          "content": {
            "content_type": "text",
            "parts": [
              "建议第一版先做离线文字导览，准备六张植物介绍卡，再考虑语音。待办可以是整理植物名称和校对路线；这些目前都是建议，尚待你确认。"
            ]
          }
        }
      },
      "garden-assistant-alternative": {
        "id": "garden-assistant-alternative",
        "parent": "garden-user-start",
        "children": [],
        "message": {
          "id": "garden-assistant-alternative",
          "author": {
            "role": "assistant"
          },
          "create_time": 1767225680,
          "content": {
            "content_type": "text",
            "parts": [
              "另一种备选方案是先做实时地图，并要求游客联网。这个分支没有收到后续确认。"
            ]
          }
        }
      },
      "garden-user-map": {
        "id": "garden-user-map",
        "parent": "garden-assistant-plan",
        "children": [
          "garden-user-confirmed"
        ],
        "message": {
          "id": "garden-user-map",
          "author": {
            "role": "user"
          },
          "create_time": 1767225720,
          "content": {
            "content_type": "multimodal_text",
            "parts": [
              "这里有一张虚构的路线图引用；演示包没有图像文件。",
              {
                "content_type": "image_asset_pointer",
                "asset_pointer": "demo-file://garden-route-not-included",
                "name": "虚构路线图.png"
              }
            ]
          }
        }
      },
      "garden-user-confirmed": {
        "id": "garden-user-confirmed",
        "parent": "garden-user-map",
        "children": [],
        "message": {
          "id": "garden-user-confirmed",
          "author": {
            "role": "user"
          },
          "create_time": 1767225780,
          "content": {
            "content_type": "text",
            "parts": [
              "确认：第一版做离线文字导览，先整理六张植物介绍卡。语音和实时地图暂缓。下一步请先列出植物名称，路线等管理员核对后再定。"
            ]
          }
        }
      }
    }
  }
];

