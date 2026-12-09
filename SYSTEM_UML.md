# مخططات UML للنظام

المخططات التالية تصف التطبيق كما هو مطبّق حاليًا في `src/`. بيانات المستخدمين والمواد والإعارات وجلسات Refresh Token محفوظة في الذاكرة، وليست في قاعدة بيانات.

> لمحرر Mermaid Live: استخدم ملف `.mmd` واحدًا في كل مرة. ملفات الرسوم المنفصلة موجودة في [`uml-diagrams/`](./uml-diagrams/)، ومحتواها Mermaid خام من دون أغلفة Markdown.

## 1. مخطط المكونات وتدفق الطلب

```mermaid
flowchart LR
    Client["العميل HTTP"] --> Nest["NestJS bootstrap<br/>main.ts"]
    Nest --> App["AppModule"]
    App --> Library["LibraryModule"]
    App --> RootController["AppController<br/>GET /"]
    Library --> AuthController["AuthController<br/>/auth"]
    Library --> UsersController["UsersController<br/>/users"]
    Library --> BorrowablesController["BorrowablesController<br/>/borrowables"]
    Library --> LoansController["LoansController<br/>/loans"]

    AuthController --> AuthService
    UsersController --> UsersService
    BorrowablesController --> BorrowablesService
    LoansController --> LoansService
    LoansService --> UsersService
    LoansService --> BorrowablesService
    AuthService --> UsersService
    AuthService --> JwtService["JwtService"]

    UsersService --> UserMap["Map: users + password hashes"]
    BorrowablesService --> ItemMap["Map: borrowable items"]
    LoansService --> LoanList["Array: loan records"]
    AuthService --> RefreshMap["Map: SHA-256 refresh-token digests"]

    Request["كل طلب HTTP محمي"] --> JwtGuard["JwtAuthGuard"]
    JwtGuard --> RoleGuard["RolesGuard"]
    RoleGuard --> Route["Controller route"]
    Route --> Service["Service"]

    Library -. "middleware للـUsers/Borrowables/Loans فقط" .-> Middleware["libraryMiddleware"]
    Library -. "ردود ناجحة" .-> Envelope["ResponseEnvelopeInterceptor"]
    Library -. "قياس زمن الطلب" .-> Timing["RequestTimingInterceptor"]
    Nest -. "أخطاء HTTP" .-> Filter["GlobalHttpExceptionFilter"]
    App -. "tracing/metrics" .-> Observe["NestJS Observe"]
```

`JwtAuthGuard` و`RolesGuard` مسجلان كحارسين عامّين. المسارات المعلّمة بـ`@Public()` تتجاوز التحقق من JWT، لكن المسارات الأخرى تحتاج Access Token حتى لو لم تحدد دورًا. أخطاء HTTP تمر عبر `GlobalHttpExceptionFilter`، والرد الناجح يغلّف عادةً بالشكل `{ success: true, data: ... }`.

## 2. مخطط الكلاسات والعلاقات

```mermaid
classDiagram
    class AppModule
    class LibraryModule
    AppModule --> LibraryModule

    class AuthController {
        +register(RegisterDto)
        +login(LoginDto)
        +refresh(RefreshTokenDto)
        +logout(RefreshTokenDto)
    }
    class UsersController
    class BorrowablesController
    class LoansController

    class AuthService {
        +register(userData)
        +login(email, password)
        +refresh(refreshToken)
        +logout(refreshToken)
        -issueTokenPair(user)
        -refreshSessions
    }
    class UsersService {
        -users
        -passwordHashes
        +createAuthenticatedUser(name, email, passwordHash)
        +findCredentialsByEmail(email)
        +findAuthenticatedUserById(id)
        +findById(id)
        +remove(id)
    }
    class BorrowablesService {
        -items
        +create(dto)
        +replace(id, dto)
        +update(id, changes)
        +findById(id)
        +findByCriteria(criteria)
        +findBorrowableOrThrow(target)
        +remove(id)
    }
    class LoansService {
        -loans
        -loanDays
        +borrowAsync(userId, target)
        +returnAsync(userId, target)
        +activeLoans
    }

    LibraryModule --> AuthController
    LibraryModule --> UsersController
    LibraryModule --> BorrowablesController
    LibraryModule --> LoansController
    AuthController --> AuthService
    UsersController --> UsersService
    BorrowablesController --> BorrowablesService
    LoansController --> LoansService
    AuthService --> UsersService
    LoansService --> UsersService
    LoansService --> BorrowablesService

    class Borrowable {
        <<abstract>>
        +id
        +title
        -totalCopies
        -copiesNumber
        +borrow()
        +returnItem()
        +getStatus()
    }
    class Book {
        +pages
        +author
        +yearOfPublication
        +release
    }
    class DVD {
        +minutes
    }
    class Magazine {
        +pages
    }
    Borrowable <|-- Book
    Borrowable <|-- DVD
    Borrowable <|-- Magazine
    BorrowablesService o-- "0..*" Borrowable : manages

    class User {
        +id
        +name
        +role
        -email
        -borrowed: Set~BorrowableId~
        +addLoan(id)
        +removeLoan(id)
        +hasLoan(id)
        +hasActiveLoans()
    }
    UsersService o-- "0..*" User : manages
    User ..> Borrowable : borrowed IDs

    class LoanRecord {
        <<tuple>>
        BorrowableId
        UserId
        Date dueDate
    }
    LoansService ..> LoanRecord : stores

    class UserRole {
        <<type>>
        admin
        member
    }
    User --> UserRole
```

`LoanRecord` في الكود ليس كلاسًا مستقلًا؛ هو tuple بالشكل `[borrowableId, userId, dueDate]`. العلاقة بين المستخدم والمادة محفوظة بمعرّفات المادة داخل `User.borrowed`، وبالسجل المقابل في `LoansService`.

## 3. تسلسل التسجيل وتسجيل الدخول وتجديد التوكن

```mermaid
sequenceDiagram
    actor Client as العميل
    participant Guard as JwtAuthGuard
    participant Controller as AuthController
    participant Auth as AuthService
    participant Users as UsersService
    participant JWT as JwtService
    participant Sessions as Refresh sessions Map

    Client->>Controller: POST /auth/register {name,email,password}
    Note over Controller,Guard: @Public() يتجاوز JwtAuthGuard
    Controller->>Auth: register(userData)
    Auth->>Auth: scrypt(password, random salt)
    Auth->>Users: createAuthenticatedUser(..., passwordHash)
    Users-->>Auth: User(role=member)
    Auth->>JWT: توقيع Access Token بمفتاح access
    Auth->>JWT: توقيع Refresh Token بمفتاح refresh
    Auth->>Sessions: تخزين SHA-256(refreshToken) مع userId ووقت الانتهاء
    Auth-->>Client: accessToken + refreshToken

    Client->>Controller: POST /auth/login {email,password}
    Controller->>Auth: login(email,password)
    Auth->>Users: findCredentialsByEmail(email)
    Users-->>Auth: User + passwordHash
    Auth->>Auth: scrypt ثم مقارنة ثابتة التوقيت
    Auth->>JWT: إصدار Access وRefresh جديدين
    Auth->>Sessions: تخزين بصمة Refresh Token
    Auth-->>Client: زوج التوكنات الجديد

    Client->>Guard: طلب محمي مع Authorization: Bearer accessToken
    Guard->>JWT: التحقق بمفتاح access ومن tokenUse=access
    Guard-->>Client: يسمح باستمرار الطلب

    Client->>Controller: POST /auth/refresh {refreshToken}
    Controller->>Auth: refresh(refreshToken)
    Auth->>JWT: التحقق بمفتاح refresh ومن tokenUse=refresh
    Auth->>Sessions: البحث عن بصمة التوكن
    Sessions-->>Auth: جلسة فعّالة
    Auth->>Sessions: حذف البصمة القديمة
    Auth->>JWT: إصدار زوج جديد
    Auth->>Sessions: تخزين بصمة Refresh Token الجديدة
    Auth-->>Client: زوج جديد؛ التوكن القديم لم يعد صالحًا للتجديد

    Client->>Controller: POST /auth/logout {refreshToken}
    Controller->>Auth: logout(refreshToken)
    Auth->>Sessions: حذف بصمة Refresh Token
    Auth-->>Client: 204 No Content
```

## 4. تسلسل الإعارة والإرجاع

```mermaid
sequenceDiagram
    actor Client as العميل
    participant Jwt as JwtAuthGuard
    participant Roles as RolesGuard
    participant Controller as LoansController
    participant Helpers as assertUserAccess
    participant Loans as LoansService
    participant Users as UsersService
    participant Items as BorrowablesService
    participant User as User
    participant Item as Borrowable

    Client->>Jwt: POST /loans/borrow + Access Token
    Jwt->>Roles: التحقق من صلاحية Access Token
    Roles->>Controller: الدور admin أو member
    Controller->>Helpers: assertUserAccess(userId, role, actorId)
    Helpers-->>Controller: يسمح للـadmin أو لمالك الحساب
    Controller->>Loans: borrowAsync(userId, target)
    Loans->>Users: findById(userId)
    Loans->>Items: findBorrowableOrThrow(target)
    Items-->>Loans: المادة المطابقة الوحيدة
    Loans->>User: hasLoan(itemId)
    Loans->>Item: borrow()
    Item-->>Loans: تقليل النسخ المتاحة
    Loans->>User: addLoan(itemId)
    Loans->>Loans: إضافة [itemId, userId, dueDate]
    Loans-->>Client: سجل الإعارة وتاريخ الاستحقاق

    Client->>Jwt: PATCH /loans/:id/return + Access Token
    Jwt->>Roles: التحقق من صلاحية Access Token
    Roles->>Controller: الدور admin أو member
    Controller->>Helpers: assertUserAccess(userId, role, actorId)
    Helpers-->>Controller: يسمح للـadmin أو لمالك الحساب
    Controller->>Loans: returnAsync(userId, borrowableId)
    Loans->>Users: findById(userId)
    Loans->>Items: findBorrowableOrThrow(target)
    Loans->>User: hasLoan(itemId)
    Loans->>Item: returnItem()
    Item-->>Loans: زيادة النسخ المتاحة
    Loans->>User: removeLoan(itemId)
    Loans->>Loans: حذف سجل الإعارة
    Loans-->>Client: تأكيد الإرجاع
```

## 5. صلاحيات المسارات

| المسار | الوصول |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | عام عبر `@Public()` |
| `GET /borrowables` | عام |
| `GET /borrowables/:id` | Access Token؛ لا يوجد شرط دور إضافي |
| `POST/PUT/PATCH/DELETE /borrowables` | `admin` |
| `GET /users` | `admin` |
| `GET /users/:id` | `admin` أو `member`؛ والـmember محصور ببياناته |
| `POST/PATCH/DELETE /users` | `admin` |
| `GET /loans` | `admin` |
| `POST /loans/borrow`, `PATCH /loans/:id/return` | `admin` أو `member`؛ والـmember محصور بإعاراته |
| `GET /` | يتطلب Access Token؛ لا يحمل `@Public()` حاليًا |

## 6. حدود التنفيذ الحالي

- المستخدمون والمواد والإعارات وجلسات Refresh Tokens محفوظة في `Map` أو arrays داخل الذاكرة؛ إعادة تشغيل التطبيق تمسحها.
- تسجيل الحساب العام ينشئ دور `member` فقط. لا توجد آلية HTTP حالية لتهيئة أول `admin`.
- كل endpoint غير معلّم بـ`@Public()` يحتاج Access Token، حتى لو لم يكن عليه `@Roles()`.
