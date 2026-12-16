; Установщик WhatTheLock: пошаговый мастер с боковой картинкой, русским текстом и кнопкой «Запустить» в конце.
; Файл сохранён как UTF-8 с BOM: без него NSIS ломает кириллицу.

!macro customHeader
  !ifndef MUI_WELCOMEPAGE_TITLE
    !define MUI_WELCOMEPAGE_TITLE "WhatTheLock"
  !endif
  !ifndef MUI_WELCOMEPAGE_TEXT
    !define MUI_WELCOMEPAGE_TEXT "Лаунчер для Deadlock: патчноуты, мета героев, билды, моды, прицелы и новости.$\r$\n$\r$\nУстановка займёт меньше минуты. Игра и её файлы не затрагиваются.$\r$\n$\r$\nНажми «Далее», чтобы продолжить."
  !endif
  !ifndef MUI_FINISHPAGE_TITLE
    !define MUI_FINISHPAGE_TITLE "Готово!"
  !endif
  !ifndef MUI_FINISHPAGE_TEXT
    !define MUI_FINISHPAGE_TEXT "WhatTheLock установлен. Ярлык «WTLock» лежит на рабочем столе и в меню «Пуск».$\r$\n$\r$\nНастройки и данные хранятся в %APPDATA%\WhatTheLock — при обновлении и удалении они остаются."
  !endif
  BrandingText "WhatTheLock · неофициальный лаунчер, не связан с Valve"
!macroend

; Ставим строго в C:\Program Files\<имя продукта>: обычная версия и dev-версия лежат в разных папках
!macro customInit
  StrCpy $INSTDIR "$PROGRAMFILES64\${PRODUCT_FILENAME}"
!macroend
