# Contributing to Koyomado

Koyomadoへの改善提案や不具合報告を歓迎します。

## Issue

不具合では、Koyomadoのバージョン、Windowsのバージョン、再現手順、期待した結果、実際の結果を記載してください。スクリーンショットやテストデータへ、個人情報、予定内容、Googleの認証情報を含めないでください。

## Development

必要な環境はNode.js、npm、Rust stable、Tauri 2が要求するWindows開発環境です。

```powershell
npm ci
npm run lint
npm test
npm run build
Push-Location src-tauri
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
Pop-Location
npm run tauri:build
```

ポータブル版の標準保存先は実行ファイル横の `data` です。Store版はパッケージの `LocalState` を使います。開発・テストでは合成データだけを使ってください。

## Pull request

- 変更理由と利用者への影響を説明してください。
- UI変更では、可能なら個人情報を含まないスクリーンショットを添付してください。
- 表示や操作が変わった場合は、日英のREADME、操作説明書の生成スクリプト、同梱PDF、該当する画面例、変更履歴を確認してください。撮影や検証の一時ファイルは `output/` に置き、Gitには用途が確定した画像だけを配置してください。
- 保存形式を変更する場合は、旧版読込、移行前バックアップ、回帰テストを含めてください。
- 新しい外部通信や依存関係を追加する場合は、目的、送信する情報、ライセンス、無効化方法を記載してください。

## 公開前の文書チェック

- 公開するビルドで日英の操作名を照合し、README、PDFの手順画像、Store掲載画像、配布ZIP内の案内を確認します。画像には合成データと例示パスを使います。
- READMEの公開版案内、変更履歴の未公開項目、説明書の表示版数、配布先の版数を照合します。同梱する英語PDFは通常名と互換名の内容を揃えます。Gitの差分には、試験出力、動画、配布パッケージ、実データを含めません。

明示しない限り、提出されたContributionにはApache License 2.0が適用されます。
