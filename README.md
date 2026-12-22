# AI Video Studio

Автоматизоване створення навчальних MP4 про штучний інтелект. Python, Pillow, FFmpeg. Без платних API.

## Запуск через GitHub

1. Відкрийте Actions → Render educational video → Run workflow.
2. Вкажіть project: autoencoder.
3. Preview: true — 360 × 640; false — 1080 × 1920.
4. Після завершення відкрийте запуск та завантажте educational-video у розділі Artifacts. Термін зберігання — один день.

Запуск тільки вручну, стандартний Ubuntu runner, обмеження 20 хвилин. Перед запуском перевірте Billing. Озвучування вимкнено за замовчуванням.

## Нові теми

Створіть projects/назва/script.json за прикладом projects/autoencoder/script.json. Кожна сцена має title, narration (текст субтитрів), seconds. Необов'язкові image, caption, audio. Поле music на верхньому рівні додає фонову музику. Шляхи відносні до сценарію. Використовуйте власні або ліцензовані матеріали. Без image використовується демонстраційна схема автоенкодера; для інших тем додайте власні зображення. Без music та audio ролик буде беззвучним.

## Локальний запуск (необов'язково)

Python 3.10+, FFmpeg і ffprobe у PATH.

```sh
python -m pip install -r requirements.txt
python studio.py --preview
python studio.py projects/autoencoder/script.json
python studio.py --all
```

Результати в output/. Частота 30 FPS, H.264/AAC. Переходи через затемнення, анімація наближення, субтитри на рівні сцени. Опційний Piper CLI з локальною моделлю можна підключити пізніше; цей режим не перевірено.
