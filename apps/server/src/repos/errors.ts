export class NaryadInputError extends Error {}

export class NaryadNotFoundError extends Error {
  constructor() {
    super('Наряд не найден');
  }
}

export class VersionConflictError extends Error {
  constructor() {
    super('Наряд был изменён другим пользователем. Обновите страницу и попробуйте снова.');
  }
}

export class InvalidTransitionError extends Error {
  constructor(public from: string, public to: string) {
    super(`Переход из «${from}» в «${to}» невозможен`);
  }
}
