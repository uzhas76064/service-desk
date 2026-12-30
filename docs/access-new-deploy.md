# Перенос новой выгрузки Access и переключение сервера

Подготовлено 29 декабря 2026 года. Пользователь подтвердил: на сервере были только тестовые данные; выбрана **отдельная новая БД** из `exported-db-from-dbeaver/new`. Команды на сервере выполнил пользователь. Ветка `codex/access-refresh-deploy` опубликована в origin по его разрешению. Прямое SSH/SCP-подключение с ПК не использовалось; код получен сервером через Git, архив данных загружен пользователем через Webmin.

## Подтверждённый результат переключения

Пользователь собрал и запустил коммит **b4b0522** на Node.js 22.24.0/npm 10.9.9. Импорт новой БД вернул applied:true. После переключения service-desk-pilot — active/enabled, health — ok/mysql. Проверка реального API: без авторизации 401, рабочие наряды 337, архив 1908, организации 828. HTTPS-панель открылась, пользователь вошёл новым паролем admin.

Прежняя БД сохранена, прежний каталог — `/srv/service-desk.previous-20261229`, резервные копии — `/root/sd-backup-20261229`. Новый каталог занимает `/srv/service-desk`; внешний launcher использует createShutdown. Повторять команды создания/импорта/переключения ниже не нужно: это инструкция выполненного процесса и отката.

Дополнительный браузерный вход был сохранён при основном деплое. По отдельному разрешению пользователя 30 декабря 2026 года Basic Auth снят только для kkt-pilot.dvizion.ru: операция ee5d99a завершилась APPLIED, 13 проверок прошли, Caddy validate/reload выполнены. Внешняя независимая проверка подтвердила HTTPS 200 для страницы и 401 для API без сессии, оба ответа без Basic challenge. Пользователь подтвердил, что дополнительная форма исчезла. Авторизация приложения сохранена. Реальная доставка уведомлений и перезагрузка всего офисного сервера не проверялись.

## Разрешённое снятие внешнего Basic Auth

По выводу пользователя проверены Caddy 2.10.2, контейнер `division-web-next-caddy-1`, команда `caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`, bind файла `/home/divisiondeploy/division-web-staging-20260930/Caddyfile`. User/password/hash и полная конфигурация в чат не запрашиваются.

В существующем терминале сервера:

```bash
runuser -u servicedesk -- git -C /srv/service-desk pull --ff-only
cd /srv/service-desk
python3 -B -m unittest discover -s tools -p test_remove_pilot_basic_auth.py
python3 -B tools/remove_pilot_basic_auth.py
python3 -B tools/remove_pilot_basic_auth.py --apply
```

Сборка приложения и перезапуски контейнеров для этого не нужны. Python используется только для ручной административной операции, не для работы приложения. Тесты используют временные синтетические файлы и подменённые Docker-команды, не меняют рабочую конфигурацию и БД.

Скрипт разрешает только один отдельный блок `kkt-pilot.dvizion.ru` с одним `basic_auth`/`basicauth` и ожидаемым reverse_proxy 172.23.0.1:3011. Все байты вне удалённой директивы сохраняются, включая остальные сайты и header_up. Необычная/неоднозначная структура останавливает операцию до правки.

Перед записью: закрытая копия в `/root/sd-backup-20261229/Caddyfile.before-basic-*`, временная конфигурация внутри контейнера и `caddy validate`. Запись выполняется в существующий inode bind-файла, затем используется `caddy reload`. Локальная HTTPS-проверка с SNI домена требует страницу 200 и `/api/naryads` без сессии 401; оба ответа должны быть без Basic challenge. При ошибке после записи восстанавливаются файл и конфигурация; конкурентные правки не перезаписываются. Временный файл удаляется. Содержимое конфигурации и парольные хеши в вывод не попадают.

Подтверждённый итог: `APPLIED: page=200, API without session=401, Basic challenge absent`, копия `/root/sd-backup-20261229/Caddyfile.before-basic-*`. Пользователь проверил браузер: осталась авторизация самой нарядной. Повторять операцию не нужно. Официальные справки: [basic_auth](https://caddyserver.com/docs/caddyfile/directives/basic_auth), [reload](https://caddyserver.com/docs/command-line#caddy-reload).

## Уточнение по фактическому серверу

Последующий вывод сервера подтвердил запуск через `service-desk-pilot.service` (systemd), пользователь/группа `servicedesk`, рабочий каталог `/srv/service-desk`, Node.js 22.24.0 и npm 10.9.9 из `/opt/service-desk-runtime/node22/bin`, стартовый скрипт `/etc/service-desk/office-pilot.mjs`. Файл окружения передаётся через `--env-file=/srv/service-desk/.env`. MySQL — 8.0.46. Приложение слушает существующий адрес и порт 3011, используемые прокси.

Пользователь проверил unit: прямых директив Environment нет; переопределения NODE_ENV/REPO/PORT в unit не обнаружены. Root-доступ к локальному MySQL через socket подтверждён командой чтения VERSION/CURRENT_USER. Секреты окружения не запрашивались.

Установка Node.js/PM2 и изменение Caddy не нужны. Внешний скрипт проверен: импортирует buildApp по абсолютному пути, запускает панель без Telegram-бота. Его прежний onClose закрывал пул раньше остальных обработчиков (обратный порядок Fastify); подготовлена замена `docs/deployment/office-pilot.mjs` с createShutdown. Новый код готовится рядом; прежний `/srv/service-desk` сохраняется, затем новый каталог занимает тот же путь. Unit systemd и пути сохраняются.

## Проверенная выгрузка

| Данные | Количество |
| --- | ---: |
| Наряды | 2245 |
| Рабочий список | 337 |
| Архив (выполненные) | 1908 |
| Организации | 828 |
| Наряды с организацией | 2196 |
| Исполнители, включая отсутствующих в справочнике | 12 |
| Виды работ | 24 |
| Строки работ, относящиеся к выгруженным нарядам | 2625 |
| Пары «наряд — вид работы» с сохранением количества в qty | 2614 |
| Начальные версии / события создания | 2245 / 2245 |

От прежней выгрузки: 157 новых нарядов, 243 изменённых, 6 прежних отсутствуют. Новая БД содержит только наряды из `new`; старая серверная БД сохраняется целиком.

Ограничения источника и переноса:

- Файл `ККТ_202612291731.sql` пустой. Справочник ККТ будет пустым; оборудование, серийные номера и адреса установки из него восстановить нельзя.
- Из 8300 строк таблицы «Работы» 5675 не относятся ни к одному выгруженному наряду, в том числе 3 имеют NULL вместо кода наряда. Они не создают фиктивных нарядов. Исходные файлы остаются без изменений.
- У 828 организаций переносятся название, ИНН и код Access. Организации с одинаковым ИНН остаются отдельными. Полное название, реквизиты договора, юридические/почтовые адреса, контакты доставки документов и прочие неподдерживаемые поля остаются в исходной выгрузке. Они не подставляются в поля адресов установки и контактов обслуживания.
- Существующий механизм маскирования служебных ключей/паролей в заметках сохранён: затронуты 33 наряда. Полный оригинал остаётся только в исходных файлах. `review.csv` содержит рабочие данные, остаётся локально и не входит в пакет для сервера.
- Все 12 исполнителей переносятся отключёнными, без Telegram-привязок. Для 3 исполнителей нет имени в справочнике: нужны уточнение и ручная активация. Учётные записи сотрудников/клиентов, сессии, подписки и вложения из старой тестовой БД не копируются. В новой БД миграция создаёт только начального администратора; его пароль необходимо заменить до запуска.

## Защита импорта

Миграция `014_access_clients.sql` добавляет `clients.legacy_id`; остальные миграции также требуются. Они применяются **только к новой БД**. Веб-API и права доступа не менялись.

`tools/migrate-access.mjs` читает DBeaver INSERT как данные, проверяет ключи, даты и значения; не выполняет входной SQL. Формирует шесть SQL-файлов и manifest с SHA-256 исходных файлов и результатов. Повторяющиеся работы учитываются через qty, коэффициенты берутся из выгрузки.

`tools/import-access.mjs` требует точное `--expect-database`, проверяет контрольные суммы, все миграции, InnoDB, соответствие видов работ и пустоту прикладных таблиц (кроме users и справочника work_types). По умолчанию выполняется проверка без записи. С `--apply` весь перенос коммитится одной транзакцией после сверки количеств, начальных версий 1 и событий создания. Ошибка откатывает данные и справочники. Повторный импорт в непустую БД запрещён. SQL и его значения в вывод не попадают.

Не запускайте отдельные сгенерированные SQL-файлы вручную: это обойдёт проверки и общую транзакцию.

## Локальная подготовка пакета

В PowerShell из корня проекта:

```powershell
npm run build
node tools/migrate-access.mjs exported-db-from-dbeaver/new out/access-new-20261229
```

Код доставляется через Git: ветка `codex/access-refresh-deploy` репозитория `https://github.com/uzhas76064/service-desk.git`. Сервер сам клонирует ветку в соседний каталог. Прямое подключение по SSH/SCP с локального ПК для кода не требуется; команды можно выполнять в уже доступном терминале сервера/Webmin. Master не менялась.

Для данных подготовлена папка `out/deploy-data-20261229/` с двумя файлами:

- `access-new-20261229.tar.gz` — шесть SQL-файлов и manifest; без review.csv и исходных Access-файлов;
- `SHA256SUMS` — контрольная сумма только этого архива.

Оба файла остаются вне Git. В Webmin откройте файловый менеджер (File Manager), перейдите в закрытый каталог `/root/sd-access-20261229`, выберите **File → Upload to current directory** и загрузите два файла с ПК. Это загрузка браузером через доступный Webmin, без SCP. Используйте существующий защищённый HTTPS-доступ к Webmin; не открывайте новые порты. Официальная инструкция: https://webmin.com/docs/modules/file-manager/ . Если файловый менеджер недоступен, сначала уточните доступный способ передачи; не публикуйте данные в Git, публичной ссылкой или вставкой SQL в чат.

Пакет содержит рабочие данные, его нельзя помещать в `apps/web/dist`. Прежний `out/deploy-new-20261229/code.tar.gz` для нового порядка не нужен. Актуальная инструкция доставляется вместе с Git-кодом в `docs/access-new-deploy.md`.

## Команды на фактическом сервере (systemd)

Команды выполняются пользователем в одной root-сессии Bash. Уже подтверждён доступ MySQL `root@localhost` через локальный socket без передачи пароля. Каталог передачи `/root/sd-access-20261229` создан с правами 700. Если SSH-сессия прервана, сначала восстановите значения переменных каталогов; не выбирайте новый BACKUP_DIR вместо уже сделанной резервной копии.

Предварительно проверьте доступ к origin в существующем репозитории, сохраняя работающий код:

```bash
runuser -u servicedesk -- git -C /srv/service-desk status --short
runuser -u servicedesk -- git -C /srv/service-desk fetch origin
runuser -u servicedesk -- git -C /srv/service-desk log -1 --oneline origin/codex/access-refresh-deploy
```

Если Git требует авторизацию, выполните её в терминале; пароль/токен не присылайте. Не вставляйте токен в URL. При ошибке остановитесь до подготовки каталога. Ни fetch, ни status не переключают рабочие файлы.

После загрузки двух файлов данных через Webmin и успешной проверки Git:

```bash
set -euo pipefail
umask 077
APP_DIR=/srv/service-desk
NEXT_DIR=/srv/service-desk.next-20261229
PREVIOUS_DIR=/srv/service-desk.previous-20261229
PACKAGE_DIR=/root/sd-access-20261229
BACKUP_DIR="/root/sd-backup-$(date +%Y%m%d-%H%M%S)"
NEW_DB=servicedesk_access_20261229
NODE=/opt/service-desk-runtime/node22/bin/node
export PATH="/opt/service-desk-runtime/node22/bin:$PATH"
unset DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME REPO NODE_ENV PORT
cd "$PACKAGE_DIR"
sha256sum -c SHA256SUMS

test -d "$APP_DIR"
test ! -L "$APP_DIR"
test ! -e "$NEXT_DIR"
test ! -e "$PREVIOUS_DIR"
install -d -m 700 "$BACKUP_DIR"
cp /etc/systemd/system/service-desk-pilot.service "$BACKUP_DIR/service-desk-pilot.service"
cp /etc/service-desk/office-pilot.mjs "$BACKUP_DIR/office-pilot.before.mjs"
cp "$APP_DIR/.env" "$BACKUP_DIR/env.before"
install -d -o servicedesk -g servicedesk -m 750 "$NEXT_DIR"
runuser -u servicedesk -- git clone --branch codex/access-refresh-deploy --single-branch https://github.com/uzhas76064/service-desk.git "$NEXT_DIR"
runuser -u servicedesk -- git -C "$NEXT_DIR" log -1 --oneline
install -d "$NEXT_DIR/out"
tar -xzf access-new-20261229.tar.gz -C "$NEXT_DIR/out"
install -o servicedesk -g servicedesk -m 600 "$APP_DIR/.env" "$NEXT_DIR/.env"
chown -R servicedesk:servicedesk "$NEXT_DIR"
runuser -u servicedesk -- env PATH="$PATH" NPM_CONFIG_CACHE="$NEXT_DIR/out/npm-cache" \
  bash -c 'cd "$1" && npm ci && npm run build' _ "$NEXT_DIR"
```

Старый сервис пока продолжает работать. Подготовьте новый `.env`, сохранив остальные настройки и секреты без вывода в терминал. Новый JWT_SECRET завершит старые тестовые сессии при переключении; прежний секрет остаётся в старом каталоге для отката.

```bash
"$NODE" --input-type=module - "$NEXT_DIR/.env" <<'NODE'
import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
const file = process.argv[2];
const values = {DB_NAME:'servicedesk_access_20261229', REPO:'mysql', NODE_ENV:'production', PORT:'3011', JWT_SECRET:randomBytes(32).toString('hex')};
const lines = fs.readFileSync(file,'utf8').split(/\r?\n/).filter(line => {
  const key = line.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=/)?.[1];
  return !Object.hasOwn(values,key);
});
fs.writeFileSync(file, lines.join('\n').trimEnd()+'\n'+Object.entries(values).map(([k,v])=>`${k}=${v}`).join('\n')+'\n');
console.log('Настройки новой БД и production сохранены; секреты не выводятся');
NODE
```

Сохраните настройки файлового хранилища и HTTPS origin. Если UPLOADS_DIR относительный, после переключения он относится к новому каталогу; старые файлы останутся в PREVIOUS_DIR. Не подставляйте адрес localhost вместо действующего PORTAL_ORIGIN.

## Создание отдельной БД и импорт

Следующий блок читает только текущую учётную запись приложения, формирует закрытый SQL-файл выдачи доступа и создаёт **новую** БД. Пароль приложения не выводится и не меняется. Проверяется, что приложение использует тот же экземпляр MySQL, к которому подключился администратор. Если новая БД уже существует, CREATE завершается ошибкой: не заменяйте его на DROP или очистку.

```bash
cd "$NEXT_DIR"
DB_SERVER_UUID=$(mysql --protocol=socket --user=root -NBe 'SELECT @@server_uuid')
"$NODE" --env-file="$APP_DIR/.env" --input-type=module - "$DB_SERVER_UUID" > "$BACKUP_DIR/create-new.sql" <<'NODE'
import mysql from 'mysql2/promise';
const db = await mysql.createConnection({host:process.env.DB_HOST, port:Number(process.env.DB_PORT)||3306, user:process.env.DB_USER, password:process.env.DB_PASSWORD, database:process.env.DB_NAME});
try {
  const [[row]] = await db.query('SELECT CURRENT_USER() AS account, @@server_uuid AS uuid');
  if (row.uuid !== process.argv[2]) throw new Error('Другой экземпляр MySQL; остановитесь');
  const split = row.account.lastIndexOf('@');
  if (split < 1) throw new Error('Не определена учётная запись приложения');
  console.log('CREATE DATABASE servicedesk_access_20261229 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;');
  console.log('GRANT ALL PRIVILEGES ON servicedesk_access_20261229.* TO '+mysql.escape(row.account.slice(0,split))+'@'+mysql.escape(row.account.slice(split+1))+';');
} finally { await db.end(); }
NODE
mysql --protocol=socket --user=root --default-character-set=utf8mb4 < "$BACKUP_DIR/create-new.sql"

"$NODE" --env-file=.env --input-type=module -e "if(process.env.DB_NAME !== 'servicedesk_access_20261229') throw new Error('Неверная БД'); console.log('Новая целевая БД подтверждена')"
"$NODE" --env-file=.env apps/server/dist/migrate.js
"$NODE" --env-file=.env tools/import-access.mjs out/access-new-20261229 --expect-database servicedesk_access_20261229
"$NODE" --env-file=.env tools/import-access.mjs out/access-new-20261229 --expect-database servicedesk_access_20261229 --apply
```

Проверка возвращает `applied:false`, импорт — `applied:true` и количества из таблицы. Команды миграции используют только новый `.env`. Старая БД не мигрируется. При ошибке остановитесь, не обходите защиту ручными INSERT.

До запуска задайте свой пароль администратора (12+ символов, не больше 72 байт). Он вводится скрыто и не попадает в историю shell:

```bash
read -r -s -p 'Новый пароль администратора: ' STAFF_ACCOUNT_PASSWORD
printf '\n'
export STAFF_ACCOUNT_PASSWORD
"$NODE" --env-file=.env apps/server/dist/set-staff-password.js admin
unset STAFF_ACCOUNT_PASSWORD
"$NODE" --check docs/deployment/office-pilot.mjs
```

## Резервная копия и переключение

Новая БД и код готовы; только теперь останавливайте существующий сервис. Сохраните прежнюю БД и папки. Если файловое хранилище расположено вне APP_DIR, сделайте отдельную копию этого каталога до переключения.

```bash
OLD_DB=$("$NODE" --env-file="$APP_DIR/.env" -p 'process.env.DB_NAME')
test -n "$OLD_DB"
test "$OLD_DB" != "$NEW_DB"
systemctl stop service-desk-pilot.service
mysqldump --protocol=socket --user=root --single-transaction --routines --triggers --hex-blob --default-character-set=utf8mb4 "$OLD_DB" > "$BACKUP_DIR/database.sql"
test -s "$BACKUP_DIR/database.sql"
for directory in uploads data; do
  if [ -d "$APP_DIR/$directory" ]; then
    tar -czf "$BACKUP_DIR/$directory.tar.gz" -C "$APP_DIR" "$directory"
  fi
done

test ! -e "$PREVIOUS_DIR"
test -d "$NEXT_DIR/apps/server/dist"
mv -T -- "$APP_DIR" "$PREVIOUS_DIR"
mv -T -- "$NEXT_DIR" "$APP_DIR"
install -o root -g root -m 644 "$APP_DIR/docs/deployment/office-pilot.mjs" /etc/service-desk/office-pilot.mjs
systemctl start service-desk-pilot.service
systemctl is-active service-desk-pilot.service
curl --fail --silent --show-error http://172.23.0.1:3011/api/health
```

Если curl выполнен до завершения старта, повторите его через пару секунд. В health ожидаются `status:ok`, `repo:mysql`. Unit не менялся — daemon-reload не требуется. Caddy, адрес прослушивания и порт сохранены; PM2 не используется.

Войдите по существующему HTTPS-адресу новым паролем администратора. Проверьте 337 рабочих нарядов, 1908 в архиве с серверной пагинацией, 828 организаций и карточку с видами работ/журналом. Будущие наряды остаются на главной с датами. Проверку изменения статуса выполните на отдельном новом тестовом наряде (после этого исходные количества изменятся). Уточните и активируйте исполнителей, создайте веб-аккаунты/приглашения и клиентские аккаунты по README. Telegram-бот этот пилотный скрипт по-прежнему не запускает; Web Push и клиентский кабинет требуют отдельной проверки реальной доставки и учётных записей.

## Откат

Откат сохраняет неудачный новый каталог и возвращает прежний код, `.env`, внешнюю точку входа и старую БД. DROP/обратные миграции не нужны. После начала работы пользователей сначала решите, как сохранить новые записи: в старую БД они автоматически не попадают.

```bash
systemctl stop service-desk-pilot.service
FAILED_DIR=/srv/service-desk.failed-20261229
test ! -e "$FAILED_DIR"
test -d "$PREVIOUS_DIR"
if [ -d "$APP_DIR" ]; then mv -T -- "$APP_DIR" "$FAILED_DIR"; fi
mv -T -- "$PREVIOUS_DIR" "$APP_DIR"
install -o root -g root -m 644 "$BACKUP_DIR/office-pilot.before.mjs" /etc/service-desk/office-pilot.mjs
systemctl start service-desk-pilot.service
curl --fail --silent --show-error http://172.23.0.1:3011/api/health
```

Не удаляйте старую БД, PREVIOUS_DIR и закрытую резервную папку сразу после успешного запуска. Не присылайте `.env`, SQL-данные или содержимое резервной копии в чат.

## Выполненные проверки

- После серверной сборки точечно исправлены mysql2 и cross-spawn; добавлен тест SQL mode. Совокупно проверены все 214 тестов. Перед запуском получите новый коммит в соседнем каталоге и повторите npm ci/build; успешный импорт повторять не нужно. [Результат аудита зависимостей и оставшиеся ограничения](deploy-dependency-audit.md).
- Исходное состояние: 175 тестов прошли, 26 MySQL-тестов пропущены; сборка успешна.
- После изменений: обычный прогон — 184 прошли, 29 пропущены без MySQL. С отдельной синтетической portal_test — 210 прошли, 3 проверки импорта пропущены; все 12 тестов импорта отдельно прошли на access_import_test. Таким образом, проверены все 213 тестов; три проверки транзакций используют отдельную пустую БД, несовместимую с заполненной portal_test.
- Сборка успешна; ESLint — 0 ошибок, 35 прежних предупреждений.
- Реальная выгрузка импортирована только в одноразовую access_rehearsal на 127.0.0.1:13311. Проверены количества, журнал, версии, связи; API списка/архива/организаций/исполнителей/карточки вернул 200. Повторный импорт отклонён. Проверка сбоя посередине на синтетической БД подтвердила полный откат, включая справочник коэффициентов.
- Пакетные файлы прошли сверку SHA-256 с manifest; исходные выгрузки не редактировались. Источники, SQL и пароли не добавлены в Git. В origin опубликован только код; SQL-архив и контрольная сумма данных предназначены для отдельной загрузки через Webmin.
- Дополнительно на одноразовой MySQL 8.0.46 (та же версия, что серверная) прошли все 14 миграций, 12 тестов импорта и перенос реального пакета. API подтвердил 337 рабочих, 1908 архивных нарядов и 828 организаций; журнал и версии — по 2245. Проверка выполнена на порту 13312 без подключения к рабочей БД.
- Замена внешнего скрипта прошла node --check; все 3 теста createShutdown прошли. Обратный порядок прежних onClose воспроизведён на Fastify: сначала пул, затем фоновые задачи.
- Серверная сборка, доступ к новой БД, импорт и systemd-переключение подтверждены выводом пользователя; результаты реального API и входа перечислены в начале документа. Реальная доставка уведомлений и полная перезагрузка офисного сервера не проверены. Нагрузочные проверки и миграции прежней БД не выполнялись.
