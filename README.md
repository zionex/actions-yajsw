# GitHub Action for Yet Another Java Service Wrapper

릴리즈 묶음에 넣을 [yajsw](https://yajsw.sourceforge.io/) 서비스 파일을 만듭니다.

```
<dist-path>/bin/        install-service, start-service, stop-service, uninstall-service, run-console (.bat / .sh)
<dist-path>/wrapper/    wrapper.jar, lib, scripts, templates, conf/wrapper.conf
```

## 입력

| 입력 | 설명 |
|------|------|
| `yajsw-version` | yajsw 버전. 기본값은 `13.10`(이 저장소 `v1` 릴리즈에 첨부된 zip). 다른 버전을 주면 SourceForge에서 받음 |
| `dist-path` | `bin/`과 `wrapper/`를 만들 위치. 기본값은 `./release/yajsw` |
| `service-name` | 서비스 이름(필수) |
| `java-app-main-class` | Java 메인 클래스. 클래스패스는 `<dist-path>/lib/*.jar` |
| `java-app-jar-file` | `<dist-path>`에 둘 실행 jar 파일 이름. `java-app-main-class`가 없을 때 씀 |
| `java-vm-options` | JVM 옵션. 공백으로 구분 |
| `java-max-memory` | 최대 힙 크기(MB). 기본값은 `8192` |
| `app-image` | Java가 아닌 애플리케이션의 실행 파일(`wrapper.image`). 이 값을 주면 위의 `java-*` 입력 네 개는 적용하지 않음 |
| `app-parameters` | Java가 아닌 애플리케이션의 인자. 한 줄에 하나(공백이 든 인자도 한 줄로 씀, `wrapper.app.parameter.N`) |
| `app-env` | Java가 아닌 애플리케이션의 환경 변수. 한 줄에 `KEY=VALUE` 하나(`wrapper.app.env.KEY`). 형식이 다르면 step이 실패함 |
| `wrapper-properties` | `wrapper.conf`에 더 넣을 속성. 한 줄에 하나. `app-image`와 함께 쓸 때만 적용 |
| `wait-service-scripts` | `true`이면 `start-service.bat`과 `stop-service.bat`을 Windows 서비스가 `RUNNING` / `STOPPED`가 될 때까지 기다리는 판으로 바꿈(최대 90초, 시간이 넘으면 종료 코드 1). 불리언이 아닌 값을 주면 step이 실패함 |

애플리케이션의 작업 디렉터리는 `<dist-path>`(`${wrapper_home}/..`)입니다. 래퍼 자체가 Java로 돌기 때문에 Java가 아닌 애플리케이션을 올리는 서버에도 Java가 필요합니다.

## 예시

Java 애플리케이션:

```yaml
- uses: zionex/actions-yajsw@v2
  with:
    dist-path: './release/my-server'
    service-name: 'MyServer'
    java-app-jar-file: 'my-server.jar'
    java-vm-options: '-Duser.home=${wrapper_home}/..'
```

Java가 아닌 애플리케이션(가상 환경의 Python. 실행 파일은 설정 안의 식이 실행 시점에 OS에 맞게 고름):

```yaml
- uses: zionex/actions-yajsw@v2
  with:
    dist-path: './release/my-server'
    service-name: 'MyServer'
    app-image: "${wrapper_home}/../.venv/${if (System.getProperty('os.name').toLowerCase().contains('win')) return 'Scripts/python.exe' else return 'bin/python'}"
    app-parameters: 'src/main/python/main.py'
    app-env: 'PYTHONUTF8=1'
    wrapper-properties: |
      wrapper.shutdown.timeout=10
      wrapper.jvm_exit.timeout=5
    wait-service-scripts: 'true'
```

## 빌드

액션이 실제로 실행하는 것은 `dist/index.js`입니다. `src/index.ts`를 고치면 다시 빌드해서 함께 커밋합니다.

```
npm ci
npx @vercel/ncc build ./src/index.ts -o dist --license licenses.txt
```

## 배포

`package.json`의 `version`을 올려 `main`에 push한 뒤 Actions의 `Release` 워크플로를 실행합니다. 주 버전으로 태그와 릴리즈가 만들어집니다(`2.0.0` → `v2`). 워크플로에서는 그 태그로 참조합니다(`zionex/actions-yajsw@v2`).

- `app-image` 등 Java가 아닌 애플리케이션용 입력은 `v2`부터 있습니다. `v1`은 Java 애플리케이션 입력만 받습니다.
- yajsw 13.10 zip은 버전과 상관없이 `v1` 릴리즈에 첨부된 것을 내려받습니다. `v1` 릴리즈를 지우면 안 됩니다.
