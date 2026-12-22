# AI Video Studio v1.2

Автоматизоване створення навчальних MP4 про штучний інтелект. Python, Pillow, FFmpeg. Без платних API.

## Вебстудія та бібліотека

[Відкрити AI Video Studio](https://lotoslena-maker.github.io/AI-Video-Studio/). У бібліотеці є 10 сценаріїв українською, по 6 сцен і 55 секунд:

- Autoencoder — [`autoencoder`](projects/autoencoder/script.json)
- CNN — [`cnn`](projects/cnn/script.json)
- RNN / LSTM — [`rnn`](projects/rnn/script.json)
- Transformer — [`transformer`](projects/transformer/script.json)
- LLM — [`llm`](projects/llm/script.json)
- RAG — [`rag`](projects/rag/script.json)
- MCP — [`mcp`](projects/mcp/script.json)
- AI Agents — [`ai_agents`](projects/ai_agents/script.json)
- Reinforcement Learning — [`reinforcement_learning`](projects/reinforcement_learning/script.json)
- DQN — [`dqn`](projects/dqn/script.json)

Вибери тему в бібліотеці, відредагуй сцени та скопіюй або завантаж JSON. Для збереження власної версії внеси файл до репозиторію. Кнопка «Завантажити з GitHub» читає збережену версію, а бібліотека відкриває початкові шаблони. Редактор не запускає Actions та не публікує зміни автоматично.

Нові сценарії поки не містять ілюстрацій, музики чи озвучування. Без зображень автоенкодер має демонстраційну схему, інші проєкти — нейтральний фон із номером сцени. Підключайте власні або ліцензовані матеріали.

## Запуск через GitHub

1. Відкрийте Actions → Render educational video → Run workflow.
2. Вкажіть project: ідентифікатор теми, наприклад autoencoder, transformer або rag.
3. Preview: true — 360 × 640; false — 1080 × 1920.
4. Після завершення відкрийте запуск та завантажте educational-video у розділі Artifacts. Термін зберігання — один день.

Запуск тільки вручну, стандартний Ubuntu runner, обмеження 20 хвилин. Перед запуском перевірте Billing. Озвучування вимкнено за замовчуванням.

## Нові теми

Створіть projects/назва/script.json за прикладом projects/autoencoder/script.json. Кожна сцена має title, narration (текст субтитрів), seconds. Необов'язкові image, caption, audio. Поле music на верхньому рівні додає фонову музику. Шляхи відносні до сценарію. Використовуйте власні або ліцензовані матеріали. Без image для autoencoder використовується демонстраційна схема, для інших проєктів — нейтральний фон із номером сцени. Без music та audio ролик буде беззвучним.

## Локальний запуск (необов'язково)

Python 3.10+, FFmpeg і ffprobe у PATH.

```sh
python -m pip install -r requirements.txt
python studio.py --preview
python studio.py projects/autoencoder/script.json
python studio.py --all
```

Результати в output/. Частота 30 FPS, H.264/AAC. Переходи через затемнення, анімація наближення, субтитри на рівні сцени. Опційний Piper CLI з локальною моделлю можна підключити пізніше; цей режим не перевірено.
