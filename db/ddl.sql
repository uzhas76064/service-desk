-- [ВидыРабот] определение

-- Drop table

-- DROP TABLE [ВидыРабот];

CREATE TABLE [ВидыРабот] (
	[КодВидаРабот] INTEGER NOT NULL,
	[ВидРабот] VARCHAR(50),
	[Коэффициент] NUMERIC(100,2),
	CONSTRAINT SYS_PK_10446 PRIMARY KEY ([КодВидаРабот])
);


-- [Исполнители] определение

-- Drop table

-- DROP TABLE [Исполнители];

CREATE TABLE [Исполнители] (
	[КодИсполнителя] INTEGER,
	ФИО VARCHAR(60),
	[ФамилияИО] VARCHAR(50),
	[МобТелефон] VARCHAR(20)
);
CREATE UNIQUE INDEX ИСПОЛНИТЕЛИ_PRIMARYKEY ON [Исполнители] ([КодИсполнителя]);


-- ККТ определение

-- Drop table

-- DROP TABLE ККТ;

CREATE TABLE ККТ (
	[КодККТ] INTEGER,
	[КодКлиента] INTEGER,
	[КодМодели] INTEGER,
	[ЗаводскойНомер] VARCHAR(20),
	[РегНомер] VARCHAR(20),
	[ГолограммаГР] VARCHAR(50),
	[ГодГолограммыГР] INTEGER,
	[ГолограммаСО] VARCHAR(50),
	[ГодГолограммыСО] INTEGER,
	[Приостановлено] BOOLEAN,
	[АдресККМ] VARCHAR(150),
	[КодМетро] INTEGER,
	[Налоговая] SMALLINT DEFAULT 0,
	[Округ] VARCHAR(10),
	[Проезд] VARCHAR(250),
	[КонтактыККМ] VARCHAR(255),
	[АктивизацияЭКЛЗ] TIMESTAMP,
	[ЗавНомЭКЛЗ] VARCHAR(50),
	[РегНомЭКЛЗ] VARCHAR(50),
	[ПарольНИ] VARCHAR(50),
	[ДатаУстМП] TIMESTAMP,
	[Заметки] VARCHAR(16777216),
	[СтоисмостьКТО] INTEGER DEFAULT 0
);
CREATE INDEX ККТ_АДРЕСККМ ON ККТ ([АдресККМ]);
CREATE INDEX ККТ_АКТИВИЗАЦИЯЭКЛЗ ON ККТ ([АктивизацияЭКЛЗ]);
CREATE INDEX ККТ_ДАТАУСТМП ON ККТ ([ДатаУстМП]);
CREATE INDEX ККТ_ЗАВОДСКОЙНОМЕР ON ККТ ([ЗаводскойНомер]);
CREATE INDEX ККТ_ККТКОДМЕТРО ON ККТ ([КодМетро]);
CREATE INDEX ККТ_КОДКАСС ON ККТ ([КодККТ]);
CREATE INDEX ККТ_КОДКЛИЕНТА ON ККТ ([КодКлиента]);
CREATE INDEX ККТ_КОДМОДЕЛИ ON ККТ ([КодМодели]);
CREATE INDEX ККТ_ОКРУГ ON ККТ ([Округ]);
CREATE INDEX ККТ_ПРИОСТАНОВЛЕНО ON ККТ ([Приостановлено]);
CREATE INDEX ККТ_РЕГНОМЕР ON ККТ ([РегНомер]);


-- [Клиент] определение

-- Drop table

-- DROP TABLE [Клиент];

CREATE TABLE [Клиент] (
	[КодКлиента] INTEGER NOT NULL,
	[Название] VARCHAR(255),
	[ПолнНазвание] VARCHAR(255),
	[ВидДеятельности] VARCHAR(100),
	ИНН VARCHAR(15),
	[НомерДоговора] VARCHAR(15),
	[ДатаДоговора] TIMESTAMP,
	[ДоговорС] VARCHAR(12),
	[ЮрАдрес] VARCHAR(150),
	[ФормаДоставкиДок] VARCHAR(12),
	[ПериодДоставкиДок] VARCHAR(15),
	[УсловияДоставки] VARCHAR(100),
	[ФормаТекДоставка] VARCHAR(12),
	[ДатаТекДоставка] TIMESTAMP,
	[ТекущаяДоставка] BOOLEAN,
	[ПочтовыйАдрес] VARCHAR(16777216),
	[EMail] VARCHAR(50),
	[АдресДок] VARCHAR(255),
	[КодМетро] INTEGER,
	[ПроездДок] VARCHAR(16777216),
	[КонтактыДок] VARCHAR(16777216),
	[Заметки] VARCHAR(16777216),
	CONSTRAINT SYS_PK_10457 PRIMARY KEY ([КодКлиента])
);
CREATE INDEX КЛИЕНТ_АДРЕСДОК ON [Клиент] ([АдресДок]);
CREATE INDEX КЛИЕНТ_КЛИЕНТКОДМЕТРО ON [Клиент] ([КодМетро]);
CREATE INDEX КЛИЕНТ_НАЗВАНИЕ ON [Клиент] ([Название]);
CREATE INDEX КЛИЕНТ_НОМЕРДОГОВОРА ON [Клиент] ([НомерДоговора]);
CREATE INDEX КЛИЕНТ_ПЕРИОДДОСТАВКИДОК ON [Клиент] ([ПериодДоставкиДок]);
CREATE INDEX КЛИЕНТ_ФОРМАДОСТАВКИДОК ON [Клиент] ([ФормаДоставкиДок]);
CREATE INDEX КЛИЕНТ_ФОРМАДОСТАВКИДОКНАЗВАНИЕ ON [Клиент] ([ФормаДоставкиДок],[Название]);


-- [Работы] определение

-- Drop table

-- DROP TABLE [Работы];

CREATE TABLE [Работы] (
	[КодРаботы] INTEGER NOT NULL,
	[КодУслуги] INTEGER,
	[КодККТ] INTEGER,
	[КодВидаРабот] INTEGER NOT NULL,
	CONSTRAINT SYS_PK_10461 PRIMARY KEY ([КодРаботы])
);
CREATE INDEX РАБОТЫ_КОДВИДАРАБОТ ON [Работы] ([КодВидаРабот]);
CREATE INDEX РАБОТЫ_КОДЗАЯВКИ ON [Работы] ([КодУслуги]);
CREATE INDEX РАБОТЫ_КОДККТ ON [Работы] ([КодККТ]);
CREATE INDEX РАБОТЫ_КОДРАБОТЫ ON [Работы] ([КодРаботы]);


-- [ТипыУслуг] определение

-- Drop table

-- DROP TABLE [ТипыУслуг];

CREATE TABLE [ТипыУслуг] (
	[КодТипаУслуги] INTEGER NOT NULL,
	[ТипУслуги] VARCHAR(25),
	[Плановая] BOOLEAN,
	CONSTRAINT SYS_PK_10466 PRIMARY KEY ([КодТипаУслуги])
);


-- [Услуги] определение

-- Drop table

-- DROP TABLE [Услуги];

CREATE TABLE [Услуги] (
	[КодУслуги] INTEGER,
	[Выполнено] BOOLEAN,
	[ТипУслуги] INTEGER DEFAULT 1,
	[Дата] TIMESTAMP,
	[Время] TIMESTAMP,
	[Выезд] BOOLEAN,
	[КодКлиента] INTEGER,
	[Место] VARCHAR(255),
	[Контакты] VARCHAR(255),
	[Заметки] VARCHAR(255),
	[КодИсполнителя] INTEGER,
	[ВРасчет] BOOLEAN DEFAULT true
);
CREATE INDEX УСЛУГИ_ВЫПОЛНЕНОДАТАВРЕМЯ ON [Услуги] ([Выполнено],[Дата],[Время]);
CREATE INDEX УСЛУГИ_КОДЗАЯВКИ ON [Услуги] ([КодУслуги]);
CREATE INDEX УСЛУГИ_КОДИСПОЛНИТЕЛЯ ON [Услуги] ([КодИсполнителя]);
CREATE INDEX УСЛУГИ_КОДКЛИЕНТА ON [Услуги] ([КодКлиента]);