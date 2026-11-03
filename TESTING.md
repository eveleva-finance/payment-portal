# Manual test cases

Ручные тест-кейсы для проверки всего функционала, разработанного на сегодняшний день (Фаза 1 целиком, весь кусок Фазы 2, и первый кусок Фазы 3 — cost centres + Owner Approval). Для каждого кейса: предусловия, шаги, ожидаемый результат. Все файлы — из папки `test-invoices/`.

Перед началом: запусти приложение (`npm run dev` или `npm run start`), открой `http://localhost:3000` (или URL твоего деплоя на Render).

---

## Блок A. Базовый цикл заявки (Фаза 1)

### TC1 — Полный happy path: от загрузки до одобрения

**Шаги:**
1. На главной странице загрузи `invoice-1-techsupply-usd.pdf`.
2. Дождись, пока статус заявки станет **Awaiting Confirmation**.
3. Проверь, что поля автоматически заполнены: Vendor = `TechSupply Inc.`, Amount = `4250.00`, Currency = `USD`, Account Number = `0041239876`, Routing Number = `121000358`, SWIFT = `FCBKUS6S` — у каждого поля рядом написана степень уверенности (`confident`).
4. Нажми **Confirm and send for review**.
5. Статус должен стать **FC Review**. Появится баннер **Beneficiary: New vendor — not yet verified**.
6. В поле "Vendor Administrator" введи `Jordan Blake`, нажми **Verify beneficiary**.
7. Нажми **Approve**.

**Ожидаемый результат:** статус — **Approved**. В блоке "Outcome" появляется зелёный баннер **Payment instruction: ... Valid**. В журнале внизу — все шаги по порядку: Invoice uploaded → Fields extracted → Requester confirmed → Beneficiary matched → Beneficiary verified → Request approved → Payment instruction built.

---

### TC2 — Распознавание разных форматов/языков счетов

**Шаги:**
1. Загрузи `invoice-2-baltic-eur.pdf` (Латвия, EUR, IBAN+SWIFT). Проверь: Vendor = `Baltic Logistics SIA`, Amount = `7380.00`, Currency = `EUR`, IBAN = `LV80BANK0000435195001`.
2. Загрузи `invoice-3-kyivenergobud-uah.pdf` (украинский счёт). Проверь: Vendor = `ТОВ «Київенергобуд»`, Amount = `128400.00`, Currency = `UAH`, IBAN = `UA903052992990004149123456789`.

**Ожидаемый результат:** оба счёта полностью распознаются несмотря на разный язык/формат/валюту — ни одно поле не должно остаться пустым (кроме тех, которых реально нет на счёте, например SWIFT у украинского).

---

### TC3 — Return for correction (возврат на доработку)

**Шаги:**
1. Загрузи любой счёт, дойди до статуса **FC Review**.
2. В поле "Comment" впиши любую причину, например `Нужно уточнить сумму`.
3. Нажми **Return for correction**.

**Ожидаемый результат:** статус откатывается на **Awaiting Confirmation**, поля снова редактируемые. В журнале появляется запись "Returned to requester for correction" с твоим комментарием. Попытка нажать **Return**/**Reject** без комментария должна выдать ошибку `Enter a reason in the comment field`.

---

### TC4 — Reject (отклонение)

**Шаги:**
1. Дойди до **FC Review** на любой заявке.
2. Впиши причину в Comment, нажми **Reject**.

**Ожидаемый результат:** статус — **Rejected** (терминальный, дальше ничего делать нельзя). На карточке отображается блок "Rejection reason" с твоим текстом.

---

### TC5 — Журнал аудита

**Шаги:** открой любую завершённую (Approved/Rejected) заявку и посмотри на блок "Audit Journal".

**Ожидаемый результат:** видна полная хронология — кто, когда, что сделал, и какой переход статуса вызвал (`Awaiting Confirmation → FC Review` и т.д.). Записей для редактирования/удаления в интерфейсе нет — журнал только дополняется (на уровне базы это обеспечивает триггер Postgres, блокирующий `UPDATE`/`DELETE`).

---

## Блок B. Реестр бенефициаров (Фаза 2)

### TC6 — NEW: блокировка одобрения до верификации

**Шаги:**
1. Загрузи и подтверди `invoice-1-techsupply-usd.pdf` (новый вендор).
2. На **FC Review**, **не** проводя верификацию, попробуй сразу нажать **Approve**.

**Ожидаемый результат:** кнопка **Approve** неактивна (disabled), подсказка — "Verify the beneficiary above before approving". Без верификации одобрить нельзя.

---

### TC7 — MATCHED: повторный платёж тому же вендору

**Предусловие:** `invoice-1` уже одобрен (реквизиты TechSupply Inc. верифицированы и в деле).

**Шаги:**
1. Загрузи `invoice-4-techsupply-usd-repeat.pdf` (тот же вендор, те же реквизиты, другая сумма — $1,150).
2. Подтверди данные.

**Ожидаемый результат:** баннер — **Matches this vendor's verified record** (зелёный). Кнопка **Approve** сразу активна, верификация не требуется.

---

### TC8 — MISMATCH: сменились банковские реквизиты + невалидный IBAN

**Предусловие:** `invoice-1` уже одобрен.

**Шаги:**
1. Загрузи `invoice-5-techsupply-usd-changed-bank.pdf` (тот же вендор, но другой банк, другая страна, сумма $3,100).
2. Подтверди данные.

**Ожидаемый результат:** баннер — **Bank details changed since last payment** (warning), одобрение заблокировано, требуется верификация. Проверь с `Jordan Blake` → верифицируется. После Approve в финальном Payment instruction должно быть написано **Invalid** (IBAN в этом счёте намеренно с ошибкой в контрольной сумме) — верификация подтверждает личность вендора, но не спасает от опечатки в IBAN.

---

## Блок C. Роль Vendor Administrator и разделение обязанностей

### TC9 — Доступ только у признанных администраторов

**Шаги:** на экране **FC Review** любой непроверенной заявки введи в поле верификации случайное имя, например `Иван Иванов`, нажми **Verify beneficiary**.

**Ожидаемый результат:** ошибка `"Иван Иванов" is not a recognized Vendor Administrator or deputy`. Верифицировать может только `Jordan Blake` или `Casey Lin`.

---

### TC10 — Разделение обязанностей

**Шаги:**
1. Загрузи новый счёт, на шаге подтверждения в поле "Requester" впиши `Jordan Blake`.
2. Дойди до **FC Review**.
3. Попробуй верифицировать бенефициара от имени `Jordan Blake`.

**Ожидаемый результат:** ошибка `The Vendor Administrator must be independent of this request's requester and Financial Controller`. То же самое произойдёт, если имя `Jordan Blake` ввести в поле "Controller" (FC) вместо "Requester".

---

### TC11 — Порог второго верификатора ($10 000+)

**Шаги:**
1. Загрузи `invoice-6-highland-usd-large.pdf` (новый вендор, $18,500 — выше порога).
2. Подтверди, дойди до **FC Review**.
3. Верифицируй от имени `Jordan Blake`.
4. Проверь, что **Approve** всё ещё неактивна — должно появиться новое поле "Second Vendor Administrator (must differ from the first)".
5. Попробуй ввести снова `Jordan Blake` в это поле — должна быть ошибка (нужен **другой** человек).
6. Введи `Casey Lin`, нажми **Confirm second verification**.

**Ожидаемый результат:** только после подтверждения вторым, независимым администратором кнопка **Approve** становится активной. В баннере — две строки: "Verified by Jordan Blake..." и "Second-verified by Casey Lin...".

---

## Блок D. Способ оплаты, код назначения платежа, шаблоны экспорта

### TC12 — Блокировка одобрения для валюты без активного способа оплаты (CAD)

**Шаги:**
1. Загрузи `invoice-1-techsupply-usd.pdf`.
2. На экране подтверждения вручную измени поле "Currency" с `USD` на `CAD`.
3. Подтверди, верифицируй бенефициара, попробуй нажать **Approve**.

**Ожидаемый результат:** ошибка `No active payment means for currency "CAD" — this payer entity isn't confirmed to pay in it yet`. Для CAD в демо намеренно нет активного способа оплаты — одобрить такую заявку нельзя в принципе (хотя верификация бенефициара могла пройти успешно).

---

### TC13 — Обязательный код назначения платежа (UAH/PLN)

**Шаги:**
1. Загрузи `invoice-3-kyivenergobud-uah.pdf` (валюта UAH).
2. На экране подтверждения проверь: под полем "Payment purpose" появилось новое поле **"Purpose-of-payment code (required for UAH)"** с выпадающим списком.
3. Попробуй нажать **Confirm and send for review**, не выбрав код.

**Ожидаемый результат:** ошибка `Select a valid purpose-of-payment code for UAH payments`. Выбери любой код (например `002 — Payment for services rendered`) — подтверждение должно пройти. На утверждённой заявке в итоговом Payment instruction будет видна строка "Purpose code: 002".

*Дополнительно (опционально):* возьми любой другой счёт и вручную смени Currency на `PLN` — то же самое поле должно появиться со списком польских кодов (`GDS`, `SCVE`, `RENT`, `ROYA`).

---

### TC14 — Справочник шаблонов банковской выгрузки

**Шаги:** в сайдбаре слева нажми **Export Templates**.

**Ожидаемый результат:** открывается страница `/bank-export-templates` с тремя карточками — **PrivatBank (UA)**, **Chase (US)**, **mBank (PL)** — у каждой список колонок (Column/Source field/Transform/Max length) и формат разделителей/дат. Это справочная, нередактируемая страница — ничего нажать нельзя, сам экспорт файла сюда не подключён (это будущая Фаза 4).

---

## Блок E. Cost Centres и Owner Approval (Фаза 3)

### TC15 — Добавление департамента через портал + разделение обязанностей

**Шаги:**
1. В сайдбаре слева нажми **Cost Centres**.
2. Проверь, что в таблице уже есть **IT (Avery Chen)** и **Legal (Morgan Reyes)**, оба со статусом **Active**.
3. В форме "Add a department" введи Department = `Sales`, Budget owner = `Jordan Blake` (это один из Vendor Administrator'ов), нажми **Add department**.
4. Увидев ошибку, исправь имя владельца на любое другое, например `Dana Oyelaran`, нажми ещё раз.

**Ожидаемый результат:** на шаге 3 — ошибка `"Jordan Blake" is a Vendor Administrator — they cannot also be a budget owner (§6b segregation of duties)`, департамент не создаётся. На шаге 4 — департамент `Sales` появляется в таблице со статусом Active.

---

### TC16 — Привязка заявки к cost centre при подтверждении

**Шаги:**
1. Загрузи любой счёт, например `invoice-2-baltic-eur.pdf`.
2. На экране подтверждения в поле **"Cost centre (optional)"** выбери `IT (Avery Chen)`.
3. Нажми **Confirm and send for review**.

**Ожидаемый результат:** статус заявки становится **Owner Approval** (фиолетовая плашка), а **не** FC Review. В блоке "Request data" появляется строка **Cost Centre: IT (Avery Chen)**. В журнале аудита запись о подтверждении содержит `costCentre: — → IT (Avery Chen)` — название, а не технический идентификатор.

---

### TC17 — Owner Approval: доступ только у владельца бюджета

**Предусловие:** заявка из TC16, в статусе **Owner Approval**, cost centre — IT.

**Шаги:**
1. В панели **"Budget owner approval"** впиши в поле "Budget owner" любое другое имя, например `Random Person`, нажми **Approve**.
2. Исправь имя на `Avery Chen`, нажми **Approve** ещё раз.

**Ожидаемый результат:** на шаге 1 — ошибка `Only Avery Chen, the budget owner for IT, may act on this request`, статус не меняется. На шаге 2 — статус становится **FC Review**, в журнале — запись "Budget owner approved the request".

---

### TC18 — Owner Approval: Reject и Return for correction

Это **две независимые заявки** — не используй одну и ту же заявку для обеих частей, иначе вторая часть не сработает (первая заявка после Reject попадёт в терминальный статус **Rejected** и там больше ничего нельзя будет сделать).

**Часть 1 — Reject:**
1. Загрузи счёт (например `invoice-1-techsupply-usd.pdf`), на подтверждении выбери cost centre `Legal (Morgan Reyes)`, подтверди — статус станет **Owner Approval**.
2. Попробуй нажать **Reject** без комментария.
3. Впиши причину в Comment, нажми **Reject** от имени `Morgan Reyes`.

**Ожидаемый результат части 1:** шаг 2 — ошибка `Enter a reason in the comment field`. Шаг 3 — статус **Rejected** (терминальный), блок "Rejection reason" содержит твой текст.

**Часть 2 — Return for correction (НОВАЯ заявка, не та, что в части 1):**
4. На главной странице (**Requests** в сайдбаре) загрузи **ещё один, другой** счёт (например `invoice-4-techsupply-usd-repeat.pdf`). После загрузки тебя автоматически перебросит на страницу **этой новой** заявки — убедись, что в адресной строке другой ID/номер заявки, не тот, что в части 1.
5. На подтверждении выбери cost centre `Legal (Morgan Reyes)`, подтверди — статус станет **Owner Approval**.
6. Впиши причину в Comment, нажми **Return for correction** от имени `Morgan Reyes`.

**Ожидаемый результат части 2:** статус возвращается на **Awaiting Confirmation**, все поля снова редактируемые (включая выбранный cost centre — он остаётся выбранным).

---

### TC19 — Регрессия: заявка без cost centre идёт сразу в FC Review

**Шаги:**
1. Загрузи любой счёт.
2. На экране подтверждения оставь поле "Cost centre" со значением `— none —`.
3. Подтверди.

**Ожидаемый результат:** статус сразу становится **FC Review**, минуя Owner Approval — поведение не отличается от того, что было до появления cost centres. Это ключевая регрессия: Owner Approval не должен навязываться заявкам, у которых нет привязанного департамента.

---

## Блок F. Пороги и routing_config (Фаза 3)

### TC20 — Доступ к редактированию только у CEO/CFO

**Шаги:**
1. В сайдбаре слева нажми **Thresholds**.
2. Убедись, что таблица показывает все 15 ключей (CFO release/approval threshold, категории, SLA-часы, mandate tolerance/duration, vendor second-verifier threshold, no-invoice cap, invoice reminders) с их текущими значениями — изначально это значения, засеянные из дизайн-документа (например, `cfo_release_threshold_usd` = 10000).
3. Ничего не меняя в значениях, впиши в поле "Changed by" имя `Random Person`, в "Reason" — `test`, нажми **Save changes**.
4. Исправь имя на `Dana Whitfield` (или `Sam Osei`), нажми ещё раз (с незаполненным Reason).
5. Заполни Reason, нажми ещё раз.

**Ожидаемый результат:** на шаге 3, раз значения не менялись — ошибка `No values were changed` (никакой API-вызов не уходит). Измени любое значение (например, `blocker_sla_hours` на `6`) и повтори шаги 3–5: шаг 3 — ошибка `"Random Person" is not a recognized CEO or CFO — routing_config is theirs alone to edit`; шаг 4 — ошибка `A reason is required for every change (§3)`; шаг 5 — изменение сохраняется, в блоке "Change history" ниже появляется новая версия (`v2`, или следующий номер) с твоим именем, причиной и diff вида `{"blocker_sla_hours":{"to":6,"from":4}}`.

---

### TC21 — Порог второго верификатора читается из routing_config

Проверяет, что `vendor_two_verifier_threshold_usd` больше не захардкожен, а реально читается из таблицы на каждом запросе.

**Шаги:**
1. Загрузи `invoice-6-highland-usd-large.pdf` (сумма $18,500) — подтверди без cost centre, чтобы заявка сразу попала в **FC Review**.
2. Если у этого вендора уже есть ранее верифицированный бенефициар (`MATCHED`), блок верификации не покажется — это нормально, тогда для чистоты теста вместо этого выгрузи ПДФ с новым, ранее не встречавшимся названием вендора (или временно переименуй `vendorName` на экране подтверждения во что-то уникальное перед подтверждением), чтобы получить статус **NEW**.
3. На странице заявки убедись, что текст баннера называет сумму именно в $10,000 (текущее сохранённое значение `vendor_two_verifier_threshold_usd`).
4. Открой **Thresholds**, измени `vendor_two_verifier_threshold_usd` на `20000` (сумма выше суммы заявки), заполни Changed by/Reason, сохрани.
5. Вернись на страницу заявки и обнови её (F5).
6. Верни порог обратно на `10000` тем же способом (Reason: откат тестового изменения), чтобы не ломать поведение для остальных тест-кейсов.

**Ожидаемый результат:** после шага 1 (с NEW-бенефициаром) при сумме $18,500 и пороге $10,000 после первой верификации появляется требование **второй**, независимой верификации (текст "a second, independent Vendor Administrator must also verify..."). После шага 4–5, с порогом $20,000 (выше суммы заявки), это требование на той же заявке исчезает — достаточно одной верификации. После шага 6 поведение возвращается к исходному.

---

## Блок G. CFO Decision (Фаза 3)

### TC22 — Release: сумма выше порога, без особых категорий

**Шаги:**
1. Загрузи `invoice-6-highland-usd-large.pdf` (сумма $18,500, выше `cfo_release_threshold_usd` = $10,000). Подтверди **без** cost centre.
2. На **FC Review** верифицируй бенефициара при необходимости (см. TC11), затем нажми **Approve**.
3. Проверь, что открылось.

**Ожидаемый результат:** статус становится **CFO Decision** (бирюзовая плашка), а не Approved. Заголовок панели — "CFO decision — Release", текст поясняет "The amount is already approved — this is only about payment timing", в списке причин — `Amount is at or above the CFO release threshold ($10,000)`. Кнопка действия называется **Release** (не Approve). В журнале — запись "Financial Controller passed the request to the CFO" с тем же текстом причины.

---

### TC23 — Release: доступ только у CFO, затем сам Release

**Предусловие:** заявка из TC22, в статусе **CFO Decision** (Release).

**Шаги:**
1. В поле "CFO" впиши `Dana Whitfield` (это CEO, не CFO), нажми **Release**.
2. Исправь на `Sam Osei`, нажми **Release** ещё раз.

**Ожидаемый результат:** шаг 1 — ошибка `Only Sam Osei, the CFO, may act on this request` (CEO, при всех правах на `/routing-config`, не может выпускать платежи). Шаг 2 — статус становится **Approved**, строится payment instruction (как и при прямом approve с FC Review), в журнале — "CFO released the payment" → "Payment instruction built...".

---

### TC24 — Approval: cost centre `Legal` всегда требует одобрения CFO, независимо от суммы

**Шаги:**
1. Загрузи небольшой счёт (например `invoice-2-baltic-eur.pdf`, сумма ниже порогов), на подтверждении выбери cost centre `Legal (Morgan Reyes)`.
2. Одобри на **Owner Approval** от имени `Morgan Reyes`.
3. На **FC Review** нажми **Approve**.

**Ожидаемый результат:** статус становится **CFO Decision**, но в режиме **Approval** (не Release) — заголовок "CFO decision — Approval", причина: `Cost centre "Legal" always requires CFO approval`. Это срабатывает даже на маленькой сумме, в отличие от TC22. Кнопка действия — **Approve** (не Release).

---

### TC25 — Approval: Reject и Return for correction

**Предусловие:** заявка из TC24, в статусе **CFO Decision** (Approval).

**Шаги:**
1. Попробуй нажать **Release** (если видна) или через API/повторно проверь, что кнопка **Approve** есть, а не Release.
2. Нажми **Reject** без комментария.
3. Впиши причину, нажми **Reject** от имени `Sam Osei`.

**Ожидаемый результат:** шаг 2 — ошибка `Enter a reason in the comment field`. Шаг 3 — статус **Rejected** (терминальный), "Rejection reason" содержит введённый текст, в журнале — "CFO rejected the request".

---

### TC26 — Регрессия: без совпавшего триггера заявка идёт сразу в Approved

**Шаги:**
1. Загрузи небольшой счёт на небольшую сумму (ниже $10,000), без cost centre (или с cost centre `IT`, которой нет ни в одном из списков категорий).
2. Дойди до **FC Review**, верифицируй бенефициара при необходимости, нажми **Approve**.

**Ожидаемый результат:** статус сразу становится **Approved** — **CFO Decision** пропускается полностью, поведение идентично тому, что было до появления этого этапа. Это ключевая регрессия: CFO Decision не должен навязываться заявкам, для которых ни один порог/категория не сработали.

---

## Блок H. Mandates (Фаза 3)

### TC27 — Создание мандата: валидация и контроль доступа

**Шаги:**
1. Открой **Mandates** в сайдбаре.
2. В форме "Create a mandate" укажи Vendor = `НесуществующийВендор`, остальные поля произвольно (валюта USD, сумма 100, cost centre IT, даты в пределах года, owner = `Avery Chen`, CFO = `Sam Osei`), нажми **Create mandate**.
3. Исправь Vendor на `TechSupply Inc` (вендор должен уже встречаться хотя бы в одном счёте — используй `invoice-1-techsupply-usd.pdf`, если ещё не загружал его раньше), Budget owner sign-off впиши `Случайное Имя`, нажми ещё раз.
4. Исправь Budget owner на `Avery Chen`, CFO sign-off впиши `Случайное Имя`, нажми ещё раз.
5. Исправь CFO sign-off на `Sam Osei`, Valid from `2026-01-01`, Valid to `2028-01-01` (больше 12 месяцев), нажми ещё раз.
6. Исправь Valid to на `2026-12-31`, нажми ещё раз.

**Ожидаемый результат:** шаг 2 — ошибка `No beneficiary record found for "НесуществующийВендор"...`. Шаг 3 — ошибка `Only Avery Chen, the budget owner for IT, may approve this mandate`. Шаг 4 — ошибка `Only Sam Osei, the CFO, may approve this mandate`. Шаг 5 — ошибка про `mandate_max_duration_months`. Шаг 6 — мандат создаётся и появляется в таблице "All mandates" со статусом **Active**.

---

### TC28 — MATCHED: заявка пропускает Owner Approval и наследует cost centre мандата

**Предусловие:** мандат из TC27 (vendor `TechSupply Inc`, USD, сумма равна сумме счёта `invoice-1-techsupply-usd.pdf`, cost centre IT).

**Шаги:**
1. Загрузи `invoice-1-techsupply-usd.pdf`.
2. На экране подтверждения оставь поле "Cost centre" пустым (`— none —`), подтверди.

**Ожидаемый результат:** статус сразу становится **FC Review** (не Owner Approval, даже притом что cost centre не выбирался), в блоке "Request data" — **Cost Centre: IT (Avery Chen)** (унаследовано от мандата), строка **Mandate** показывает `<имя мандата> — matched (variance +0%)`. В журнале запись о подтверждении явно называет мандат и то, что заявка пропускает владельца.

---

### TC29 — MATCHED, одобрено: draw засчитан, повторный тот же период — DEVIATED

**Предусловие:** заявка из TC28, в статусе **FC Review**.

**Шаги:**
1. Нажми **Approve** (верифицируй бенефициара при необходимости).
2. Загрузи ещё один счёт того же вендора на ту же сумму, с датой счёта в том же месяце (например `invoice-4-techsupply-usd-repeat.pdf`), подтверди без cost centre.
3. Дойди до **FC Review** этой новой заявки и нажми **Approve**.

**Ожидаемый результат:** шаг 1 — статус **Approved** напрямую (без CFO Decision — расхождения нет). Шаг 2 — заявка показывает **Mandate: ... — deviated**, т.к. на этот период мандат (`max_draws_per_period = 1`) уже выбран. Шаг 3 — статус становится **CFO Decision** (Approval), причина — `Mandate deviation (variance +0.0%)`, несмотря на то, что сумма точно совпадает с мандатом. После одобрения CFO (`Sam Osei`, Approve) заявка становится **Approved**, но новый draw **не** создаётся повторно для этого периода (это не видно напрямую в UI — ключевая проверка в том, что ошибка не возникает и заявка всё равно успешно утверждается).

---

### TC30 — Деviation по сумме (вне допуска) и приостановка мандата

**Шаги:**
1. Загрузи счёт того же вендора с суммой, отличающейся от суммы мандата более чем на допуск (по умолчанию ±5% — введи сумму на подтверждении, отличающуюся, скажем, на 20%), с датой в **новом** месяце (чтобы не упереться в лимит TC29), подтверди без cost centre.
2. Проверь блок "Mandate" на странице заявки.
3. На **Mandates** нажми **Suspend** у этого мандата, указав CFO `Dana Whitfield` (это CEO, не CFO).
4. Исправь на `Sam Osei`, нажми **Suspend** ещё раз.
5. Загрузи ещё один счёт того же вендора, в пределах допуска по сумме, в новом месяце, подтверди.

**Ожидаемый результат:** шаг 2 — **Mandate: ... — deviated**, с указанием варианса (например `+20.0%`). Шаг 3 — ошибка `Only Sam Osei, the CFO, may change a mandate's status`. Шаг 4 — мандат переходит в статус **Suspended**. Шаг 5 — несмотря на то, что сумма и период в порядке, заявка всё равно **deviated** (мандат приостановлен) — подтверждает, что приостановленный мандат всегда расходится, независимо от суммы.

---

## Блок I. No-invoice route (Фаза 3, §9a)

### TC31 — Создание: закрытый список причин и обязательная заметка для "Other"

**Шаги:**
1. На главной странице найди блок **"No invoice? (§9a)"**.
2. В выпадающем списке "Reason" выбери `Other, with the FC's prior agreement`.
3. Нажми **Submit without an invoice**, не заполняя заметку.
4. Впиши в появившееся поле заметку, например `Courier reimbursement, agreed with Demo FC`, нажми ещё раз.

**Ожидаемый результат:** шаг 2 — под списком появляется текстовое поле "Note (required)". Шаг 3 — ошибка `"Other, with the FC's prior agreement" requires a note — what it is, and which FC agreed`. Шаг 4 — заявка создаётся и открывается её страница сразу в статусе **Awaiting Confirmation**, слева вместо PDF — панель **"No invoice (§9a)"** с причиной и текстом заметки.

---

### TC32 — Ручной ввод и порог суммы (`no_invoice_max_usd`)

**Предусловие:** заявка из TC31 (или новая, с причиной `Bank charge or fee` — заметка не нужна).

**Шаги:**
1. На экране подтверждения все поля пустые — впиши Vendor = `City Bank`, Amount = `1500`, Currency = `USD`, остальное на выбор, подтверди.
2. Исправь Amount на `45`, подтверди снова.

**Ожидаемый результат:** шаг 1 — ошибка `Amount is above the no-invoice route's cap ($1,000)...`, заявка остаётся в Awaiting Confirmation (возвращена реквестеру — именно так и задумано в §9a). Шаг 2 — заявка подтверждается, статус **FC Review** (или **Owner Approval**, если выбрать cost centre). Проверь также на странице заявки: блок "Mandate" не показывается вовсе (в отличие от обычных заявок) — `mandateState` всегда `NONE` для no-invoice маршрута, что видно, даже если у вендора есть активный мандат.

---

### TC33 — Всегда CFO Decision, независимо от суммы и категории

**Предусловие:** заявка из TC32, сумма $45 (ниже любых порогов `cfo_release_threshold_usd`/`cfo_approval_threshold_usd`), без cost centre.

**Шаги:**
1. Верифицируй бенефициара при необходимости (`Jordan Blake`), нажми **Approve** на FC Review.

**Ожидаемый результат:** несмотря на маленькую сумму и отсутствие cost centre, статус становится **CFO Decision** в режиме **Approval**, причина — `No invoice (§9a) — reserved CFO approval, always required`. Этот триггер не настраивается — он не читается из routing_config и не может быть выключен ни при каких значениях порогов.

---

### TC34 — Нет файла: страница заявки и `/api/files`

**Шаги:**
1. Открой любую no-invoice заявку.
2. Попробуй открыть напрямую `/api/files/<id заявки>` в новой вкладке.

**Ожидаемый результат:** на странице заявки нет iframe с PDF — вместо него текстовый блок "No invoice (§9a)" с причиной. Прямой запрос к `/api/files/<id>` возвращает `404` с ошибкой `No file attached to this request (§9a no-invoice route)`.

---

## Блок J. Re-coding из FC Review (Фаза 3, §5)

### TC35 — Re-code отправляет заявку новому владельцу бюджета

**Шаги:**
1. Загрузи любой счёт, подтверди **без** cost centre (или с одной из двух), чтобы заявка дошла до **FC Review**.
2. Прокрути вниз до блока **"Re-code (§5)"** на экране FC Review.
3. Нажми **Re-code**, не выбирая cost centre и не вписывая комментарий.
4. Выбери cost centre `IT (Avery Chen)` (или любую, отличную от текущей), но без комментария, нажми **Re-code**.
5. Впиши комментарий, например `This is IT department spend`, нажми **Re-code** ещё раз.

**Ожидаемый результат:** шаг 3 — ошибка `Enter a reason in the comment field` (или про выбор cost centre, если пусто и то, и другое). Шаг 4 — ошибка `Enter a reason in the comment field`. Шаг 5 — статус становится **Owner Approval**, панель "Budget owner approval" показывает владельца новой cost centre (`Avery Chen`), а не старой. В журнале — запись "Re-coded to a different cost centre by the FC" с резолвленным diff (`"—" → "IT (Avery Chen)"` или `"<старая>" → "IT (Avery Chen)"`), а не raw ID.

---

### TC36 — После re-code новый владелец одобряет, старый — не может

**Предусловие:** заявка из TC35, в статусе **Owner Approval**, cost centre = IT.

**Шаги:**
1. На панели "Budget owner approval" впиши `Morgan Reyes` (владелец Legal, не IT), нажми **Approve**.
2. Исправь на `Avery Chen`, нажми **Approve** ещё раз.

**Ожидаемый результат:** шаг 1 — ошибка `Only Avery Chen, the budget owner for IT, may act on this request`. Шаг 2 — статус становится **FC Review** — заявка вернулась к FC, уже под новой кодировкой.

---

### TC37 — Re-code запрещён для matched mandate draw

**Предусловие:** активный мандат на вендора с суммой и валютой, совпадающими с новым счётом (см. Блок H), и датой счёта внутри `valid_from`/`valid_to` мандата.

**Шаги:**
1. Загрузи счёт того же вендора, с той же суммой, с датой внутри периода мандата — подтверди. Статус должен стать **FC Review**, а блок "Mandate" на странице заявки — показывать **matched**.
2. На FC Review попробуй выбрать любую cost centre в блоке "Re-code" и нажать **Re-code**.

**Ожидаемый результат:** шаг 1 — `mandateState: MATCHED`. Шаг 2 — вместо формы re-code показывается только текст `This is a matched mandate draw — its coding comes from the mandate, not the FC. Supersede the mandate instead of re-coding this request.` (поля выбора cost centre и кнопка не отображаются вовсе).

---

## Блок K. Delegation и CFO deputy (Фаза 3, §7)

### TC38 — Budget owner delegation: только сам владелец может её создать

**Шаги:**
1. Открой **Delegation** в сайдбаре.
2. В блоке "Budget owner delegation" впиши "You" = `Avery Chen`, "Delegate to" = `Taylor Reed`, cost centre оставь `— all of mine —`, даты — любой диапазон на ближайшую неделю. Нажми **Create delegation**.
3. Повтори, но "You" впиши `Morgan Reyes` (владелец Legal, не IT) с теми же остальными полями.

**Ожидаемый результат:** шаг 2 — делегирование создаётся и появляется в таблице "All owner delegations" с Cost centre = "All cost centres owned". Шаг 3 — тоже создаётся (Morgan Reyes — реальный владелец Legal, так что это валидно) — обе строки видны в таблице. Если же попытаться создать делегирование от имени несуществующего владельца (например `Nobody`), будет ошибка `"Nobody" is not the owner of any active cost centre`.

---

### TC39 — Делегат действует на Owner Approval вместо владельца

**Предусловие:** делегирование из TC38 (`Avery Chen → Taylor Reed`, все cost centres, окно покрывает сегодня).

**Шаги:**
1. Загрузи любой счёт, на подтверждении выбери cost centre `IT (Avery Chen)`.
2. На экране **Owner Approval** впиши в поле "Budget owner" случайное имя, не владельца и не делегата, нажми **Approve**.
3. Исправь на `Taylor Reed` (делегат, не сам владелец), нажми **Approve** ещё раз.

**Ожидаемый результат:** шаг 2 — ошибка `Only Avery Chen, the budget owner for IT (or an active delegate), may act on this request`. Шаг 3 — статус становится **FC Review**. В журнале запись "Budget owner approved the request (acting as delegate for Avery Chen)" — явно видно, что действовал делегат, а не сам владелец.

---

### TC40 — CFO deputy: активировать может только CEO/CFO, деятельность по режиму

**Шаги:**
1. В блоке "CFO deputy" впиши Mode = `Standing (always)`, Activated by = `Random Person`, Reason = `test`, нажми **Activate deputy**.
2. Исправь Activated by на `Dana Whitfield` (CEO), нажми ещё раз.
3. Дойди до любой заявки в статусе **CFO Decision**. Впиши в поле "CFO" имя `Priya Kapoor` (это и есть деputy), нажми Release/Approve.

**Ожидаемый результат:** шаг 1 — ошибка `Only the CEO or the CFO may activate the deputy`. Шаг 2 — активация создаётся, в таблице "Deputy activation history" — строка `STANDING`, статус **Active**. Шаг 3 — заявка успешно переходит в **Approved** от имени `Priya Kapoor` — деputy действует наравне с CFO (`Sam Osei`), хотя сам не является CFO.

---

### TC41 — Отзыв деputy немедленно убирает доступ

**Предусловие:** активация из TC40 (STANDING, активна).

**Шаги:**
1. В строке активации впиши в поле рядом с кнопкой **Revoke** имя `Random Person`, нажми **Revoke**.
2. Исправь на `Sam Osei` (CFO), нажми **Revoke** ещё раз.
3. Дойди до новой заявки в статусе **CFO Decision**, попробуй выполнить действие от имени `Priya Kapoor`.

**Ожидаемый результат:** шаг 1 — ошибка `Only the CEO or the CFO may revoke the deputy`. Шаг 2 — статус активации меняется на **Revoked**. Шаг 3 — ошибка `Only Sam Osei, the CFO (or an activated deputy), may act on this request` — деputy больше не может действовать.

---

### TC42 — ABSENCE-режим: доступ только внутри указанного окна дат

**Шаги:**
1. В блоке "CFO deputy" выбери Mode = `Absence (dated window)`, укажи даты в прошлом (например, месяц назад), Activated by = `Sam Osei`, Reason = `test past`, нажми **Activate deputy**.
2. На новой заявке в статусе **CFO Decision** попробуй действовать от имени `Priya Kapoor`.
3. Создай ещё одну активацию с датами, покрывающими сегодняшний день, нажми **Activate deputy**.
4. Повтори попытку на той же заявке от имени `Priya Kapoor`.

**Ожидаемый результат:** шаг 1 — активация создаётся (прошедшее окно — не ошибка валидации, просто не будет активным). Шаг 2 — ошибка доступа (окно уже прошло). Шаг 3 — таблица показывает новую строку со статусом **Active**. Шаг 4 — действие проходит успешно.

---

## Блок L. Аутентификация и пользователи (`/login`, `/users`)

### TC43 — Бутстрап Super Admin

**Предусловие:** `SUPER_ADMIN_EMAIL` и `SUPER_ADMIN_PASSWORD` заданы в окружении; в базе ещё нет ни одного Super Admin.

**Шаги:**
1. Открой `/login`, впиши `SUPER_ADMIN_EMAIL` и `SUPER_ADMIN_PASSWORD`, нажми **"Sign in"**.

**Ожидаемый результат:** вход проходит, в базе создаётся пользователь с ролью Super Admin. В сайдбаре снизу блок "Super Admin" и кнопка "Log out", пункт меню **Users** виден.

---

### TC44 — Приглашение: письмо и статус Invited

**Предусловие:** вошёл как Super Admin.

**Шаги:**
1. На `/users` нажми **"+ Invite user"**, заполни Email/Name, выбери роль `Financial Controller`, нажми **"Invite user"**.
2. Посмотри письмо (или лог сервера `[mailer] ...`, если почта не настроена).
3. Нажми **"Done"**, посмотри строку в таблице.

**Ожидаемый результат:** шаг 1 — плашка **"Invitation emailed"** со ссылкой и кнопкой Copy, «Valid for 7 days». Шаг 2 — тема **"You’re invited to the Payment Request Portal"**, в тексте: кто пригласил, роль, ссылка на `/set-password?token=...`, срок 7 дней. Шаг 3 — статус **Invited**, кнопка **"Resend invitation"**.

---

### TC45 — Принятие приглашения: выбор пароля

**Шаги:**
1. Открой ссылку из письма в окне инкогнито.
2. Впиши пароль `short` в оба поля, нажми **"Accept invitation"**.
3. Впиши разные пароли, нажми ещё раз.
4. Впиши `correcthorsebattery` в оба поля, нажми ещё раз.
5. Как Super Admin обнови `/users`.

**Ожидаемый результат:** шаг 1 — страница **"Welcome, <имя>"** с именем, email и ролью. Шаг 2 — `Password must be at least 8 characters`. Шаг 3 — `The passwords don’t match`. Шаг 4 — вход, переход на главную, в сайдбаре **нет** пункта Users. Шаг 5 — статус **Active**, кнопка **"Send password reset"**.

---

### TC46 — Ссылку не «съедает» открытие, только сохранение пароля

**Шаги:**
1. Пригласи нового пользователя. Как Super Admin открой ссылку из приглашения в **своём** браузере (имитация почтового сканера / случайного клика), ничего не сохраняй.
2. Открой ту же ссылку в окне инкогнито и прими приглашение.
3. Открой ссылку ещё раз.

**Ожидаемый результат:** шаг 1 — плашка **"This browser is signed in as Super Admin. Saving the password will sign you in as … instead"**; Super Admin остаётся Super Admin'ом. Шаг 2 — приглашение принимается (ссылка не была использована открытием). Шаг 3 — `This link has expired or has already been used.` и ссылка **"Forgot password?"**.

---

### TC47 — "Resend invitation" отменяет старую ссылку; "Forgot password?" для неподтвердившего

**Шаги:**
1. Пригласи пользователя, сохрани ссылку. На `/users` нажми **"Resend invitation"**.
2. Открой первую (старую) ссылку, затем новую.
3. В окне инкогнито на `/forgot-password` впиши email этого (ещё не принявшего приглашение) пользователя.

**Ожидаемый результат:** шаг 2 — старая: `This link has expired or has already been used.`, новая: страница "Welcome". Шаг 3 — сообщение, что приглашение отправлено ещё раз (действует 7 дней); приходит именно письмо-приглашение.

---

### TC48 — "Forgot password?" для активного пользователя

**Предусловие:** пользователь принял приглашение (TC45).

**Шаги:**
1. На `/login` нажми **"Forgot password?"**, впиши его email, нажми **"Email me a link"**.
2. Открой ссылку из письма «Reset your Payment Request Portal password», задай новый пароль, нажми **"Save new password"**.
3. Выйди, войди со старым паролем, затем с новым.
4. На `/forgot-password` впиши email, которого нет в системе.

**Ожидаемый результат:** шаг 1 — «We've emailed … It's valid for 1 hour». Шаг 2 — страница "Choose a new password", после сохранения — вход. Шаг 3 — старый: `Invalid email or password`, новый: вход. Шаг 4 — `This email hasn’t been invited to the Payment Request Portal.`

---

### TC49 — Смена пароля в личном кабинете требует текущий

**Шаги:**
1. На `/account` оставь "Current password" пустым, впиши New/Confirm = `anotherpassword1`, нажми **"Change password"**.
2. Впиши верный текущий пароль, New/Confirm = `anotherpassword1`, нажми ещё раз.
3. Выйди, войди со старым паролем, затем с новым.

**Ожидаемый результат:** шаг 1 — `Current password is incorrect`. Шаг 2 — `Password saved.` Шаг 3 — старый: `Invalid email or password`, новый: вход.

---

### TC50 — Неверный пароль и неизвестный email не различаются; деактивация

**Шаги:**
1. На `/login` впиши существующий email и неверный пароль; затем несуществующий email и любой пароль.
2. Как Super Admin нажми **"Deactivate"** у пользователя, который сейчас вошёл в другом окне; в его окне обнови страницу.
3. Открой ссылку приглашения/сброса, выданную этому пользователю до деактивации.

**Ожидаемый результат:** шаг 1 — оба раза `Invalid email or password`. Шаг 2 — его выкидывает на `/login`. Шаг 3 — `This account has been deactivated.`

---

### TC51 — Второй Super Admin; письмо не ушло

**Шаги:**
1. Пригласи человека с ролью **Super Admin**, прими приглашение в окне инкогнито, открой там `/users` и пригласи ещё кого-нибудь.
2. Пригласи пользователя на заведомо неверный адрес (или с выключенной почтой).

**Ожидаемый результат:** шаг 1 — у нового Super Admin есть пункт Users, приглашение проходит. Шаг 2 — жёлтая плашка **"Email not sent — <причина>"** и ссылка, которую Super Admin может переслать сам.

---

## Итого

51 кейс покрывает: загрузку/распознавание PDF (3 языка/формата), подтверждение/правки, весь статус-цикл (Approve/Reject/Return), журнал аудита, реестр бенефициаров (NEW/MATCHED/MISMATCH), роль Vendor Administrator с контролем доступа и разделением обязанностей, порог второго верификатора, матрицу способов оплаты, обязательные коды назначения платежа, справочник банковских шаблонов, реестр cost centres (с разделением обязанностей в обратную сторону), этап Owner Approval (привязка заявки, контроль доступа, approve/reject/return, регрессия без cost centre), экран Thresholds/routing_config (контроль доступа CEO/CFO, обязательная причина, версионированная история изменений, реальное потребление порога вторым верификатором), этап CFO Decision (режимы Release/Approval, контроль доступа только у CFO, reject/return, регрессия без сработавшего триггера), mandates (создание с валидацией и контролем доступа, matched-заявка пропускает Owner Approval и наследует cost centre, claim и лимит draws per period, deviation по сумме, suspend/контроль доступа CFO), no-invoice route (закрытый список причин, ручной ввод, порог суммы с возвратом реквестеру, обязательный зарезервированный CFO approval, отсутствие файла), re-coding из FC Review (перенаправление новому владельцу, резолвленный diff в журнале, запрет для matched mandate draw) delegation/CFO deputy (самостоятельное создание делегирования владельцем, делегат действует на Owner Approval, активация/отзыв deputy только CEO/CFO, режимы STANDING/ABSENCE с проверкой окна дат) и аутентификацию/пользователей (бутстрап Super Admin по паролю из окружения, письмо-приглашение и статус Invited/Active, принятие приглашения выбором пароля, устойчивость ссылки к открытию почтовыми сканерами, предупреждение при чужой ссылке, переотправку приглашения с отменой старой ссылки, "Forgot password?", смену пароля с подтверждением текущего, неразличимость ошибки неверного пароля, деактивацию, второго Super Admin и показ ссылки при сбое почты).
