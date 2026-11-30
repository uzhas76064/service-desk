# Архитектура
## Контекст
```mermaid
flowchart LR
 Client[Клиент] --> Portal[Кабинет ККТ]
 Portal --> Desk[Сервис-деск]
 Staff[Менеджер] --> Desk
 Engineer[Исполнитель] --> Desk
 Desk --> Portal
```

## Компоненты
```mermaid
flowchart LR
 React[React /portal] --> API[Fastify /api/portal]
 API --> DB[(MySQL)]
 Worker[Фоновый обработчик] --> DB
 Worker --> Adapter[Адаптер нарядов]
 Adapter --> Service[NaryadService]
 Staff[Карточка сотрудника] --> Public[Публичная переписка]
 Public --> DB
 Service --> DeskDB[(Таблицы нарядов)]
```
Один процесс Fastify и одна сборка React. Клиентский роут имеет собственные сессию, навигацию и API. SQL миграции управляют обеими областями. Развёртывание согласовано с PM2 в проекте. Сетевого вызова к собственному серверу нет. Программный контракт существующего сервиса вызывает ту же бизнес-логику, что и REST API сотрудников.
