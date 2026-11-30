# Жизненный цикл
```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Pending : подтверждение
  Pending --> Registered : получен номер
  Registered --> Working : принято в работу
  Registered --> Question : вопрос сотрудника
  Working --> Question : вопрос сотрудника
  Question --> Working : ответ по наряду в работе
  Question --> Registered : ответ до начала работ
  Working --> Done : результат
  Done --> Working : повторное открытие
  Registered --> Cancelled : подтверждена отмена
  Working --> Cancelled : подтверждена отмена
  Question --> Cancelled : подтверждена отмена
```
Доступные переходы наряда определяет packages/shared/src/statuses.ts. Диаграмма показывает типовой путь клиента. Техническая очередь ведётся отдельно. До подтверждения передачи собственный UUID позволяет восстановить карточку. Последующие обновления открытой страницы выполняются каждые 10 секунд.
