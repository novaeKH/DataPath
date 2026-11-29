import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { EmptyState, LoadingBlock } from '../components/ui/PageState'
import { formatCount } from '../lib/format'
import { runAlgorithm } from '../features/practice/algoRunner'
import { loadAlgorithmCatalog } from '../features/practice/catalog'
import {
  getPracticeProgress,
  getProjectProgress,
  updatePracticeProgress,
} from '../features/practice/progress'
import {
  EditorTextarea,
  InlineCodeText,
  PracticeBadge,
  ProgressBar,
} from '../features/practice/PracticeUi'
import type {
  AlgorithmCatalog,
  AlgorithmProblem,
  AlgorithmRunResult,
} from '../features/practice/types'

const DIFFICULTY = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const
const PRIORITY = { core: 'Core для DS', important: 'Важно', stretch: 'Дополнительно' } as const

export function AlgorithmPracticeView() {
  const { problemSlug } = useParams<{ problemSlug?: string }>()
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<AlgorithmCatalog | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [result, setResult] = useState<{ data: AlgorithmRunResult; submitted: boolean } | null>(
    null,
  )
  const [runtimeError, setRuntimeError] = useState<string | null>(null)
  const [running, setRunning] = useState<'run' | 'submit' | null>(null)
  const [solutionOpen, setSolutionOpen] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [editorExpanded, setEditorExpanded] = useState(false)
  const editorHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    let active = true
    void loadAlgorithmCatalog()
      .then((value) => active && setCatalog(value))
      .catch(
        (error) =>
          active && setLoadError(error instanceof Error ? error.message : 'AlgoPath недоступен.'),
      )
    return () => {
      active = false
    }
  }, [])

  const problem = useMemo(
    () => catalog?.problems.find((item) => item.slug === problemSlug) ?? null,
    [catalog, problemSlug],
  )
  const problemIndex = problem && catalog ? catalog.problems.indexOf(problem) : -1

  useEffect(() => {
    if (!catalog) return
    if (!problemSlug && catalog.problems.length) {
      navigate(`/studio/algorithms/${encodeURIComponent(catalog.problems[0].slug)}`, {
        replace: true,
      })
      return
    }
    if (!problem) return
    const progress = getPracticeProgress('algorithms', problem.slug)
    setCode(progress?.draft ?? problem.starter_code)
    setSolutionOpen(Boolean(progress?.solution_revealed))
    setResult(null)
    setRuntimeError(null)
    setCatalogOpen(false)
    setEditorExpanded(false)
  }, [catalog, navigate, problem, problemSlug])

  const saveDraft = (value: string) => {
    if (!problem) return
    setCode(value)
    updatePracticeProgress('algorithms', problem.slug, {
      draft: value,
      status: getPracticeProgress('algorithms', problem.slug)?.status ?? 'started',
    })
  }

  const execute = async (submit: boolean) => {
    if (!problem || !code.trim() || running) return
    setRunning(submit ? 'submit' : 'run')
    setRuntimeError(null)
    setResult(null)
    try {
      const next = await runAlgorithm(problem, code, submit)
      setResult({ data: next, submitted: submit })
      const accepted = submit && next.verdict === 'Accepted'
      const current = getPracticeProgress('algorithms', problem.slug)
      updatePracticeProgress('algorithms', problem.slug, {
        attempts: (current?.attempts ?? 0) + 1,
        draft: code,
        status: accepted ? 'solved' : (current?.status ?? 'started'),
        last_outcome:
          next.verdict === 'Accepted' || next.verdict === 'Completed' ? 'passed' : 'failed',
      })
    } catch (error) {
      setRuntimeError(error instanceof Error ? error.message : 'Не удалось выполнить Python.')
    } finally {
      setRunning(null)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        void execute(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (loadError) return <EmptyState title="AlgoPath недоступен" description={loadError} />
  if (!catalog || (!problemSlug && catalog.problems.length)) {
    return <LoadingBlock label="Загрузка AlgoPath…" rows={5} />
  }
  if (!problem) {
    return (
      <EmptyState
        title="Задача недоступна"
        description="Откройте актуальную подборку задач по паттернам."
        action={
          <Link className="dp-practice-back" to="/studio/algorithms">
            К задачам AlgoPath →
          </Link>
        }
      />
    )
  }

  const progressRows = getProjectProgress('algorithms')
  const solved = catalog.problems.filter(
    (item) => progressRows[item.slug]?.status === 'solved',
  ).length
  const percent = Math.round((solved / catalog.problems.length) * 100)
  const next = catalog.problems[problemIndex + 1]
  const groups = groupProblems(catalog)

  const selectProblem = (slug: string) => {
    setCatalogOpen(false)
    navigate(`/studio/algorithms/${encodeURIComponent(slug)}`)
  }

  const revealSolution = () => {
    setSolutionOpen(true)
    updatePracticeProgress('algorithms', problem.slug, {
      solution_revealed: true,
      help_level: 3,
      draft: code,
    })
  }

  return (
    <div className="dp-practice-workspace dp-algo-workspace mx-auto w-full max-w-[1540px]">
      <header className="dp-practice-workspace-header">
        <div>
          <Link to="/studio" className="dp-practice-back">
            ← Практика
          </Link>
          <h1>AlgoPath</h1>
          <p>Python для DS/ML интервью · задачи по паттернам</p>
        </div>
        <div className="dp-practice-total-progress">
          <span>
            {solved}/{catalog.problems.length}
          </span>
          <ProgressBar
            value={percent}
            label={`AlgoPath: решено ${solved} из ${catalog.problems.length}`}
          />
        </div>
      </header>

      <div className="dp-algo-toolbar">
        <button
          type="button"
          aria-expanded={catalogOpen}
          aria-controls="algopath-catalog"
          onClick={() => setCatalogOpen((value) => !value)}
        >
          {catalogOpen
            ? 'Скрыть каталог'
            : `Каталог · ${problemIndex + 1}/${catalog.problems.length}`}
        </button>
        <select
          aria-label="Задача AlgoPath"
          value={problem.slug}
          onChange={(event) => selectProblem(event.target.value)}
        >
          {groups.map((group) => (
            <optgroup key={group.title} label={group.title}>
              {group.problems.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {!editorExpanded && (
          <button
            type="button"
            className="dp-algo-jump"
            onClick={() => {
              editorHeading.current?.focus({ preventScroll: true })
              editorHeading.current?.scrollIntoView({ block: 'start' })
            }}
          >
            К редактору ↓
          </button>
        )}
      </div>

      <AlgorithmNavigator
        groups={groups}
        currentSlug={problem.slug}
        open={catalogOpen}
        onSelect={selectProblem}
      />

      <div className={`dp-algo-layout${editorExpanded ? ' is-editor-expanded' : ''}`}>
        <section
          className="dp-algo-problem"
          id="algopath-statement"
          aria-labelledby="algopath-problem-title"
          hidden={editorExpanded}
          tabIndex={0}
        >
          <ProblemStatement
            problem={problem}
            index={problemIndex}
            solved={progressRows[problem.slug]?.status === 'solved'}
          />
        </section>

        <section className="dp-algo-code-pane" aria-labelledby="algopath-editor-title">
          <div className="dp-algo-code-heading">
            <div>
              <h2 id="algopath-editor-title" ref={editorHeading} tabIndex={-1}>
                Решение
              </h2>
              <small>
                {formatCount(
                  progressRows[problem.slug]?.attempts ?? 0,
                  'запуск',
                  'запуска',
                  'запусков',
                )}
              </small>
            </div>
            <div className="dp-algo-code-controls">
              <button
                type="button"
                aria-expanded={!editorExpanded}
                aria-controls="algopath-statement"
                onClick={() => setEditorExpanded((value) => !value)}
              >
                {editorExpanded ? 'Показать условие' : 'Код на всю ширину'}
              </button>
              <button type="button" onClick={() => saveDraft(problem.starter_code)}>
                Сбросить код
              </button>
            </div>
          </div>
          <EditorTextarea
            value={code}
            onChange={saveDraft}
            language="python"
            ariaLabel="Python-редактор"
          />
          <div className="dp-practice-actions">
            <Button
              variant="outline"
              onClick={() => void execute(false)}
              disabled={Boolean(running) || !code.trim()}
            >
              {running === 'run' ? 'Запускаем Python…' : '▶ Запустить примеры'}
            </Button>
            <Button onClick={() => void execute(true)} disabled={Boolean(running) || !code.trim()}>
              {running === 'submit' ? 'Проверяем все тесты…' : 'Отправить решение'}
            </Button>
          </div>
          {!result && !runtimeError && (
            <div className="dp-runtime-note">
              <strong>Первый запуск может занять несколько секунд.</strong>
              <p>
                DataPath один раз загружает локальный Python runtime. Следующие запуски будут
                быстрее.
              </p>
            </div>
          )}
          {runtimeError && <div className="dp-practice-alert is-error">{runtimeError}</div>}
          {result && (
            <AlgorithmResult
              result={result.data}
              submitted={result.submitted}
              publicCount={problem.public_tests.length}
            />
          )}

          <div className="dp-solution-actions">
            {!solutionOpen ? (
              <button onClick={revealSolution}>Показать разбор и эталон</button>
            ) : (
              <section className="dp-algo-solution">
                <span>{problem.solution_title ?? 'Разбор'}</span>
                <p>
                  <InlineCodeText>{problem.explanation_ru}</InlineCodeText>
                </p>
                {problem.reference && (
                  <p>
                    <a
                      href={problem.reference.url}
                      target="_blank"
                      rel="noreferrer"
                      className="dp-practice-back"
                    >
                      {problem.reference.label} ↗
                    </a>
                  </p>
                )}
                <pre>
                  <code>{problem.canonical_solution}</code>
                </pre>
                <div>
                  <strong>Время: {problem.time_complexity}</strong>
                  <strong>Память: {problem.space_complexity}</strong>
                </div>
                {problem.alternative_solutions?.map((variant) => (
                  <details className="dp-algo-alternative" key={variant.title}>
                    <summary>{variant.title}</summary>
                    <p>
                      <InlineCodeText>{variant.explanation}</InlineCodeText>
                    </p>
                    <pre>
                      <code>{variant.code}</code>
                    </pre>
                    <div>
                      <strong>Время: {variant.time_complexity}</strong>
                      <strong>Память: {variant.space_complexity}</strong>
                    </div>
                  </details>
                ))}
              </section>
            )}
          </div>

          {next && (
            <Link
              className="dp-next-practice-task"
              to={`/studio/algorithms/${encodeURIComponent(next.slug)}`}
            >
              <span>Следующая задача</span>
              <strong>{next.title}</strong>
              <i>→</i>
            </Link>
          )}
        </section>
      </div>
    </div>
  )
}

function groupProblems(catalog: AlgorithmCatalog) {
  const byTopic = new Map<string, AlgorithmProblem[]>()
  for (const problem of catalog.problems) {
    const problems = byTopic.get(problem.topic)
    if (problems) problems.push(problem)
    else byTopic.set(problem.topic, [problem])
  }
  return [...byTopic].map(([title, problems]) => ({
    title,
    problems,
    guide: catalog.groups?.find((group) => group.title === title),
  }))
}

function AlgorithmNavigator({
  groups,
  currentSlug,
  open,
  onSelect,
}: {
  groups: ReturnType<typeof groupProblems>
  currentSlug: string
  open: boolean
  onSelect: (slug: string) => void
}) {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const progress = getProjectProgress('algorithms')
  const search = query.trim().toLocaleLowerCase('ru')
  const visibleGroups = groups
    .filter((group) => !topic || group.title === topic)
    .map((group) => ({
      ...group,
      matches: group.problems.filter((problem) => {
        const matchesDifficulty =
          !difficulty ||
          (difficulty === 'easy-medium'
            ? problem.difficulty !== 'hard'
            : problem.difficulty === difficulty)
        return (
          matchesDifficulty &&
          [
            problem.title,
            problem.pattern,
            group.title,
            group.guide?.id.replaceAll('-', ' '),
            problem.slug.replaceAll('-', ' '),
          ]
            .join(' ')
            .toLocaleLowerCase('ru')
            .includes(search)
        )
      }),
    }))
    .filter((group) => group.matches.length > 0)
  return (
    <aside
      id="algopath-catalog"
      className="dp-algo-navigator"
      aria-label="Каталог AlgoPath"
      hidden={!open}
    >
      <div className="dp-algo-filters">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти задачу или паттерн…"
          aria-label="Поиск задач AlgoPath"
        />
        <select
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          aria-label="Паттерн AlgoPath"
        >
          <option value="">Все паттерны</option>
          {groups.map((group) => (
            <option key={group.title}>{group.title}</option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(event) => setDifficulty(event.target.value)}
          aria-label="Сложность AlgoPath"
        >
          <option value="">Любая сложность</option>
          <option value="easy-medium">Easy и Medium</option>
          {Object.entries(DIFFICULTY).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="dp-algo-task-list">
        {visibleGroups.length === 0 && <p className="dp-algo-empty">Задачи не найдены.</p>}
        {visibleGroups.map((group) => {
          const solved = group.problems.filter(
            (problem) => progress[problem.slug]?.status === 'solved',
          ).length
          return (
            <section className="dp-algo-pattern" key={group.title} aria-label={group.title}>
              <div className="dp-algo-pattern-heading">
                <h2>{group.title}</h2>
                <span>
                  {solved} из {group.problems.length} решено
                </span>
              </div>
              {group.guide && <p>{group.guide.description}</p>}
              {group.matches.map((problem) => (
                <button
                  key={problem.slug}
                  onClick={() => onSelect(problem.slug)}
                  className={problem.slug === currentSlug ? 'is-active' : ''}
                  aria-current={problem.slug === currentSlug ? 'true' : undefined}
                >
                  <i
                    className={
                      progress[problem.slug]?.status === 'solved'
                        ? 'is-solved'
                        : progress[problem.slug]
                          ? 'is-started'
                          : ''
                    }
                  />
                  <span>
                    <strong>{problem.title}</strong>
                    <small>
                      {DIFFICULTY[problem.difficulty]} · {problem.pattern}
                    </small>
                  </span>
                </button>
              ))}
            </section>
          )
        })}
      </div>
    </aside>
  )
}

function ProblemStatement({
  problem,
  index,
  solved,
}: {
  problem: AlgorithmProblem
  index: number
  solved: boolean
}) {
  return (
    <article>
      <div className="dp-task-kicker">
        {problem.topic} · Задача {index + 1}
      </div>
      <h2 id="algopath-problem-title">{problem.title}</h2>
      <div className="dp-task-badges">
        <PracticeBadge tone={problem.difficulty}>{DIFFICULTY[problem.difficulty]}</PracticeBadge>
        <PracticeBadge tone={problem.interview_priority}>
          {PRIORITY[problem.interview_priority]}
        </PracticeBadge>
        <PracticeBadge>{problem.pattern}</PracticeBadge>
        {solved && <PracticeBadge tone="success">Решено ✓</PracticeBadge>}
      </div>
      {problem.why_relevant_ru && (
        <div className="dp-why-interview">
          <span>Зачем на DS-собеседовании</span>
          <p>
            <InlineCodeText>{problem.why_relevant_ru}</InlineCodeText>
          </p>
        </div>
      )}
      <section className="dp-problem-copy">
        <p>
          <InlineCodeText>{problem.statement_ru}</InlineCodeText>
        </p>
      </section>
      <h3>Что нужно реализовать</h3>
      <pre>
        <code>{problem.function_signature}</code>
      </pre>
      <h3>Вход и результат</h3>
      <p>
        <InlineCodeText>{problem.input_description_ru}</InlineCodeText>
      </p>
      <p>
        <InlineCodeText>{problem.output_description_ru}</InlineCodeText>
      </p>
      <h3>Ограничения</h3>
      <ul>
        {problem.constraints_ru.map((item) => (
          <li key={item}>
            <InlineCodeText>{item}</InlineCodeText>
          </li>
        ))}
      </ul>
      {problem.edge_cases_ru && problem.edge_cases_ru.length > 0 && (
        <>
          <h3>Крайние случаи</h3>
          <ul>
            {problem.edge_cases_ru.map((item) => (
              <li key={item}>
                <InlineCodeText>{item}</InlineCodeText>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Примеры</h3>
      {problem.examples.map((example, index) => (
        <div className="dp-problem-example" key={index}>
          <div>
            <span>Вход</span>
            <code>{prettyJson(example.input_json)}</code>
          </div>
          <div>
            <span>Выход</span>
            <code>{prettyJson(example.output_json)}</code>
          </div>
          <p>
            <InlineCodeText>{example.explanation_ru}</InlineCodeText>
          </p>
        </div>
      ))}
      <h3>Типичные ошибки</h3>
      <ul>
        {problem.common_mistakes_ru.map((item) => (
          <li key={item}>
            <InlineCodeText>{item}</InlineCodeText>
          </li>
        ))}
      </ul>
    </article>
  )
}

function AlgorithmResult({
  result,
  publicCount,
  submitted,
}: {
  result: AlgorithmRunResult
  publicCount: number
  submitted: boolean
}) {
  const success = result.verdict === 'Accepted' || result.verdict === 'Completed'
  return (
    <section className={`dp-practice-result ${success ? 'is-success' : 'is-wrong'}`}>
      <div className="dp-result-heading">
        <strong>{success && !submitted ? 'Примеры пройдены' : verdictLabel(result.verdict)}</strong>
        <span>
          {result.passed}/{result.total} тестов · {Math.round(result.total_time_ms)} мс
        </span>
      </div>
      {result.error && (
        <pre className="dp-runtime-error">
          <code>{result.error}</code>
        </pre>
      )}
      {result.stdout && (
        <details>
          <summary>stdout</summary>
          <pre>
            <code>{result.stdout}</code>
          </pre>
        </details>
      )}
      <div className="dp-test-results">
        {result.details.map((detail) => {
          const hidden = detail.test_index >= publicCount
          return (
            <details key={detail.test_index} open={!detail.passed}>
              <summary>
                <span className={detail.passed ? 'is-pass' : 'is-fail'}>
                  {detail.passed ? '✓' : '×'}
                </span>
                {hidden
                  ? `Скрытый тест ${detail.test_index - publicCount + 1}`
                  : `Публичный тест ${detail.test_index + 1}`}
                <small>{Math.round(detail.elapsed_ms * 10) / 10} мс</small>
              </summary>
              {!hidden && (
                <div>
                  <p>
                    <span>Вход</span>
                    <code>{formatValue(detail.input)}</code>
                  </p>
                  <p>
                    <span>Получено</span>
                    <code>{formatValue(detail.actual)}</code>
                  </p>
                  <p>
                    <span>Ожидалось</span>
                    <code>{formatValue(detail.expected)}</code>
                  </p>
                </div>
              )}
              {detail.error && (
                <pre>
                  <code>{detail.error}</code>
                </pre>
              )}
              {detail.diagnostic && <p>{detail.diagnostic}</p>}
            </details>
          )
        })}
      </div>
    </section>
  )
}

function prettyJson(value: string) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}
function formatValue(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}
function verdictLabel(verdict: string) {
  return (
    (
      {
        Accepted: 'Решение принято',
        Completed: 'Выполнено',
        'Wrong Answer': 'Неверный ответ',
        'Compilation Error': 'Ошибка в коде',
        'Runtime Error': 'Ошибка выполнения',
        'Invalid Function Signature': 'Проверьте сигнатуру',
      } as Record<string, string>
    )[verdict] ?? verdict
  )
}
