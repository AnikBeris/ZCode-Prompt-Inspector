# Реестр агентов

Состав агентов проекта и их текущие задачи. Ведёт агент `PI-docs`. Источник состава — файлы в `.zcode/agents/`.

Актуально на: 2026-12-26 22:08.

## Пул проекта (`.zcode/agents/`)

| Агент | Роль | Зона ответственности | Модель | Инструменты | Текущая задача |
|---|---|---|---|---|---|
| `PI-coder` | Coder | Код и ресурсы проекта в `Project/`. Не пишет тесты, не собирает релизы. | `account:zai-start-plan/GLM-5.4` | Read, Grep, Glob, Edit, Write, Bash | нет |
| `PI-tester` | Tester | Тестовый код в `Project/`, запуск тестов на `Build/T_v<A.B.C>/`, скриншоты в `Screenshots/v<A.B.C>/`. Не меняет производственный код. | `new-provider/nvidia/nemotron-3.5-super-vl:free` | Read, Grep, Glob, Edit, Write, Bash | нет |
| `PI-builder` | Builder | Тестовые и релизные сборки в `Build/`. Не меняет код и тесты, не запускает тесты. | `account:zai-start-plan/GLM-5.4` | Read, Grep, Glob, Edit, Write, Bash | нет |
| `PI-docs` | Docs | Вся рабочая документация в `Docs/`. Не меняет код, тесты и сборки. | `new-provider/nvidia/nemotron-3.5-super-vl:free` | Read, Grep, Glob, Edit, Write, Bash | нет |
| `PI-git-publisher` | Git Publisher | Коммиты согласованных изменений. Не создаёт релизы и теги. | `new-provider/nvidia/nemotron-3.5-lightning:free` | Read, Grep, Glob, Bash | нет |
| `PI-git-releases` | Git Releases | Публикация релиза и тегирование по согласованию. Не коммитит рабочие изменения. | `new-provider/nvidia/nemotron-3.5-lightning:free` | Read, Grep, Glob, Bash | нет |
| `PI-code-reviewer` | Ревьюер (read-only) | Независимое ревью изменений: логика, регрессии, безопасность, производительность, граничные случаи. | `new-provider/nvidia/nemotron-3.5-super-vl:free` | Read, Grep, Glob, WebFetch, WebSearch | нет |
| `PI-log-analyst` | Аналитик логов (read-only) | Диагностика логов, stack trace, сообщений об ошибках, скриншотов интерфейса. | `new-provider/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | Read, Grep, Glob, WebFetch, WebSearch | нет |
| `PI-task-scout` | Разведчик задач (read-only) | Исследование проекта перед задачей: точки входа, связанные файлы, поток выполнения. | `new-provider/nvidia/nemotron-3.5-lightning:free` | Grep, Glob, WebFetch, WebSearch, Read | нет |

Роли Coder, Tester, Builder, Docs, Git Publisher, Git Releases определены в п. 1.2 `AGENTS.md`. Агенты `PI-code-reviewer`, `PI-log-analyst`, `PI-task-scout` в таблицу регламента не входят и добавлены в проект дополнительно.

## Встроенные агенты (не входят в пул проекта)

`Explore` и `general-purpose` используются оркестратором только по согласованию с пользователем.

## Ограничения пула

- Не более двух субагентов одновременно.
- Субагенты не делегируют работу самостоятельно.
- Ограничения ролей — п. 1.2 `AGENTS.md`.
