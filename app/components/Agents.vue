<script setup lang="ts">
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import {
  PANEL_SPEC,
  backdropIndex,
  evaluateEditorLayout,
  stepAtAgentTime,
  type AgentsRects,
} from '~/utils/story/customizationAndAgents'
import { DEVICES_SPEC } from '~/utils/story/devices'
import { agentsProgress, devicesProgress, linearBand } from '~/utils/story/timeline'

const ICON_CLAUDE_LG =
  "data:image/svg+xml,%3csvg%20width='24'%20height='24'%20viewBox='0%200%2024%2024'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='Icon'%20clip-path='url(%23clip0_0_234)'%3e%3cpath%20id='Vector'%20d='M4.7144%2015.9555L9.4318%2013.3084L9.5108%2013.0777L9.4318%2012.9502H9.2011L8.4118%2012.9016L5.7162%2012.8287L3.3787%2012.7316L1.1141%2012.6102L0.5434%2012.4887L0.0091%2011.7845L0.0637%2011.4323L0.5434%2011.1105L1.2294%2011.1713L2.7473%2011.2745L5.024%2011.4323L6.6754%2011.5295L9.1222%2011.7845H9.5108L9.5654%2011.6266L9.4318%2011.5295L9.3286%2011.4323L6.973%209.8356L4.423%208.1477L3.0874%207.1763L2.3649%206.6845L2.0006%206.2231L1.8428%205.2153L2.4985%204.4928L3.3788%204.5535L3.6034%204.6142L4.4959%205.3002L6.4023%206.7756L8.8916%208.6092L9.2559%208.9127L9.4016%208.8095L9.4198%208.7367L9.2558%208.4634L7.9019%206.0167L6.4569%203.5274L5.8134%202.4954L5.6434%201.876C5.5827%201.621%205.5402%201.4086%205.5402%201.1475L6.287%200.1335L6.6997%200L7.6954%200.1336L8.1144%200.4978L8.7336%201.9125L9.7354%204.1407L11.2897%207.1703L11.745%208.0688L11.9879%208.9006L12.0789%209.1556H12.2368V9.0099L12.3643%207.3039L12.6011%205.2092L12.8318%202.5135L12.9107%201.7546L13.2871%200.8439L14.0339%200.3521L14.6167%200.6314L15.0964%201.3174L15.0296%201.7607L14.7443%203.6124L14.1857%206.5145L13.8214%208.4574H14.0339L14.2768%208.2145L15.2603%206.9092L16.9117%204.8449L17.6403%204.0253L18.4903%203.1207L19.0367%202.6896H20.0688L20.8278%203.8189L20.4878%204.9846L19.4253%206.3324L18.5449%207.4738L17.2821%209.1738L16.4928%2010.5338L16.5657%2010.6431L16.7539%2010.6248L19.6074%2010.0178L21.1495%209.7384L22.9891%209.4227L23.8209%209.8113L23.9119%2010.2059L23.5841%2011.0134L21.6171%2011.4991L19.3099%2011.9605L15.8735%2012.7741L15.831%2012.8045L15.8796%2012.8652L17.4278%2013.0109L18.0896%2013.0473H19.7106L22.7281%2013.272L23.5173%2013.794L23.9909%2014.4316L23.9119%2014.9173L22.6977%2015.5366L21.0584%2015.148L17.2334%2014.2373L15.9221%2013.9094H15.7399V14.0187L16.8328%2015.0873L18.8363%2016.8965L21.3438%2019.2279L21.4713%2019.8047L21.1495%2020.2601L20.8095%2020.2115L18.6056%2018.554L17.7556%2017.8072L15.831%2016.1862H15.7035V16.3562L16.1467%2017.0058L18.4903%2020.5272L18.6117%2021.6079L18.4417%2021.96L17.8346%2022.1725L17.1667%2022.0511L15.7946%2020.1265L14.38%2017.959L13.2386%2016.0162L13.0989%2016.0952L12.4249%2023.3504L12.1093%2023.7207L11.3807%2024L10.7736%2023.5386L10.4518%2022.7918L10.7736%2021.3165L11.1622%2019.3919L11.4779%2017.8619L11.7632%2015.9615L11.9332%2015.3301L11.9211%2015.2876L11.7814%2015.3058L10.3486%2017.273L8.169%2020.2176L6.4447%2022.0632L6.0319%2022.2272L5.3155%2021.8568L5.3822%2021.195L5.783%2020.6061L8.169%2017.5704L9.6079%2015.6884L10.5369%2014.6016L10.5307%2014.4437H10.4761L4.1376%2018.5601L3.0083%2018.7058L2.5226%2018.2504L2.5834%2017.5037L2.8141%2017.2608L4.7205%2015.9494L4.7144%2015.9555Z'%20fill='%23D97757'/%3e%3c/g%3e%3cdefs%3e%3cclipPath%20id='clip0_0_234'%3e%3crect%20width='24'%20height='24'%20fill='white'/%3e%3c/clipPath%3e%3c/defs%3e%3c/svg%3e"
const ICON_CHATGPT =
  "data:image/svg+xml,%3csvg%20width='24'%20height='24'%20viewBox='0%200%2024%2024'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='Icon'%20clip-path='url(%23clip0_0_232)'%3e%3cpath%20id='Vector'%20d='M22.4235%209.80335C22.6955%208.99671%2022.7896%208.1422%2022.6995%207.29689C22.6093%206.45158%2022.337%205.63495%2021.9007%204.90154C20.5736%202.62698%2017.9062%201.45698%2015.3012%202.00677C14.5799%201.21679%2013.6602%200.627584%2012.6345%200.298327C11.6087%20-0.0309307%2010.513%20-0.0886476%209.45747%200.130973C8.4019%200.350593%207.4236%200.839818%206.62082%201.54951C5.81804%202.25921%205.21905%203.16439%204.884%204.17415C4.03816%204.34493%203.23908%204.6915%202.54017%205.19071C1.84126%205.68991%201.25862%206.33025%200.831187%207.06892C-0.510375%209.33988%20-0.205781%2012.2044%201.58428%2014.1526C1.31123%2014.9589%201.21619%2015.8132%201.30551%2016.6586C1.39484%2017.5039%201.66648%2018.3207%202.10225%2019.0543C3.43106%2021.3297%206.10013%2022.4996%208.70656%2021.9491C9.27962%2022.5845%209.98375%2023.0922%2010.7719%2023.4383C11.5601%2023.7844%2012.4142%2023.961%2013.2772%2023.9562C15.9473%2023.9586%2018.3129%2022.2614%2019.1286%2019.758C19.9743%2019.5869%2020.7732%2019.2402%2021.4721%2018.7411C22.1709%2018.2419%2022.7536%2017.6017%2023.1813%2016.8632C24.5066%2014.5963%2024.2008%2011.7474%2022.4235%209.80335ZM13.2772%2022.3884C12.2115%2022.3901%2011.1791%2022.0223%2010.3612%2021.3495L10.5051%2021.2692L15.3491%2018.5161C15.4697%2018.4465%2015.5698%2018.3472%2015.6396%2018.228C15.7094%2018.1087%2015.7465%2017.9737%2015.7473%2017.8361V11.1114L17.7952%2012.2778C17.8157%2012.2881%2017.8299%2012.3074%2017.8336%2012.3298V17.9022C17.8283%2020.3777%2015.7914%2022.3832%2013.2772%2022.3884ZM3.48356%2018.2706C2.94907%2017.3618%202.75716%2016.2966%202.94159%2015.2623L3.08541%2015.3474L7.93434%2018.1005C8.05432%2018.1698%208.19091%2018.2064%208.33002%2018.2064C8.46912%2018.2064%208.60571%2018.1698%208.72569%2018.1005L14.6489%2014.7382V17.0663C14.6484%2017.0784%2014.6451%2017.0901%2014.6392%2017.1008C14.6334%2017.1114%2014.6253%2017.1206%2014.6153%2017.1277L9.70894%2019.9139C7.52859%2021.1506%204.743%2020.4152%203.48356%2018.2706ZM2.20772%207.88123C2.74593%206.96666%203.59543%206.2691%204.60584%205.91203V11.5788C4.60402%2011.7157%204.63955%2011.8506%204.70873%2011.9694C4.7779%2012.0882%204.87819%2012.1865%204.99913%2012.2541L10.8936%2015.6023L8.84559%2016.7687C8.83452%2016.7745%208.82218%2016.7775%208.80964%2016.7775C8.79711%2016.7775%208.78476%2016.7745%208.77369%2016.7687L3.87684%2013.9874C1.70081%2012.7455%200.954562%2010.0049%202.20772%207.85769V7.88123ZM19.0327%2011.73L13.1189%208.34877L15.1622%207.18708C15.1733%207.18128%2015.1856%207.17825%2015.1982%207.17825C15.2107%207.17825%2015.2231%207.18128%2015.2342%207.18708L20.131%209.97329C20.8798%2010.3987%2021.4901%2011.025%2021.8909%2011.7791C22.2917%2012.5332%2022.4663%2013.384%2022.3944%2014.2322C22.3225%2015.0804%2022.007%2015.8909%2021.4848%2016.5692C20.9626%2017.2474%2020.2552%2017.7654%2019.4452%2018.0627V12.3958C19.4409%2012.2591%2019.4007%2012.1259%2019.3283%2012.0092C19.256%2011.8925%2019.1541%2011.7963%2019.0327%2011.73ZM21.071%208.71246L20.9271%208.62735L16.0878%205.85065C15.9671%205.78091%2015.8297%205.74415%2015.6897%205.74415C15.5498%205.74415%2015.4124%205.78091%2015.2917%205.85065L9.37313%209.21305V6.88495C9.37187%206.87312%209.37387%206.86117%209.37894%206.85036C9.38401%206.83956%209.39194%206.8303%209.40191%206.82357L14.2988%204.04206C15.0493%203.61636%2015.9073%203.40987%2016.7727%203.44672C17.638%203.48358%2018.4748%203.76226%2019.1851%204.25018C19.8955%204.7381%2020.4501%205.41508%2020.784%206.20195C21.118%206.98881%2021.2175%207.85304%2021.0709%208.69354V8.71246H21.071ZM8.25572%2012.8397L6.20775%2011.678C6.19751%2011.6719%206.18876%2011.6637%206.18212%2011.6539C6.17548%2011.6441%206.17111%2011.633%206.16931%2011.6214V6.06323C6.17045%205.21057%206.41809%204.37585%206.88328%203.65666C7.34846%202.93748%208.01198%202.36354%208.79624%202.00196C9.5805%201.64038%2010.4531%201.5061%2011.312%201.61482C12.1709%201.72354%2012.9807%202.07077%2013.6465%202.61591L13.5026%202.69622L8.65856%205.44929C8.53801%205.51892%208.43793%205.61822%208.36814%205.73745C8.29835%205.85667%208.26126%205.99172%208.2605%206.12932L8.25572%2012.8398V12.8397ZM9.36834%2010.4785L12.0063%208.98154L14.6489%2010.4786V13.4725L12.0158%2014.9695L9.37322%2013.4725L9.36834%2010.4785Z'%20fill='black'/%3e%3c/g%3e%3cdefs%3e%3cclipPath%20id='clip0_0_232'%3e%3crect%20width='24'%20height='24'%20fill='white'/%3e%3c/clipPath%3e%3c/defs%3e%3c/svg%3e"
const ICON_CURSOR =
  "data:image/svg+xml,%3csvg%20width='21'%20height='24'%20viewBox='0%200%2021%2024'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='Icon'%20clip-path='url(%23clip0_0_226)'%3e%3cpath%20id='Vector'%20d='M20.5816%205.68053L10.9974%200.133497C10.6896%20-0.0446682%2010.3099%20-0.0446682%2010.0021%200.133497L0.418443%205.68053C0.159728%205.83028%200%206.10722%200%206.40717V17.5928C0%2017.8927%200.159728%2018.1697%200.418443%2018.3194L10.0026%2023.8665C10.3104%2024.0446%2010.6901%2024.0446%2010.9979%2023.8665L20.582%2018.3194C20.8407%2018.1697%2021.0004%2017.8927%2021.0004%2017.5928V6.40717C21.0004%206.10722%2020.8407%205.83028%2020.582%205.68053H20.5816ZM19.9795%206.85552L10.7274%2022.9202C10.6649%2023.0284%2010.4998%2022.9842%2010.4998%2022.8588V12.3399C10.4998%2012.1297%2010.3877%2011.9353%2010.206%2011.8297L1.119%206.57045C1.01101%206.50776%201.05511%206.34222%201.18019%206.34222H19.6844C19.9471%206.34222%2020.1114%206.62774%2019.98%206.85597H19.9795V6.85552Z'%20fill='black'/%3e%3c/g%3e%3cdefs%3e%3cclipPath%20id='clip0_0_226'%3e%3crect%20width='21'%20height='24'%20fill='white'/%3e%3c/clipPath%3e%3c/defs%3e%3c/svg%3e"
const ICON_CLAUDE_MD =
  "data:image/svg+xml,%3csvg%20width='16'%20height='16'%20viewBox='0%200%2016%2016'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='Agent%20icon'%20clip-path='url(%23clip0_0_236)'%3e%3cpath%20id='Vector'%20d='M3.14293%2010.637L6.28787%208.87227L6.34053%208.71847L6.28787%208.63347H6.13407L5.60787%208.60107L3.8108%208.55247L2.25247%208.48773L0.742733%208.4068L0.362267%208.3258L0.00606667%207.85633L0.0424667%207.62153L0.362267%207.407L0.8196%207.44753L1.83153%207.51633L3.34933%207.62153L4.45027%207.68633L6.08147%207.85633H6.34053L6.37693%207.75107L6.28787%207.68633L6.21907%207.62153L4.64867%206.55707L2.94867%205.4318L2.05827%204.7842L1.5766%204.45633L1.33373%204.14873L1.22853%203.47687L1.66567%202.9952L2.25253%203.03567L2.40227%203.07613L2.99727%203.53347L4.2682%204.51707L5.92773%205.73947L6.1706%205.9418L6.26773%205.873L6.27987%205.82447L6.17053%205.64227L5.26793%204.01113L4.3046%202.3516L3.8756%201.6636L3.76227%201.25067C3.7218%201.08067%203.69347%200.939067%203.69347%200.765L4.19133%200.089L4.46647%200L5.13027%200.0890667L5.4096%200.331867L5.8224%201.275L6.49027%202.76047L7.52647%204.7802L7.83%205.3792L7.99193%205.93373L8.0526%206.10373H8.15787V6.0066L8.24287%204.86927L8.40073%203.4728L8.55453%201.67567L8.60713%201.16973L8.85807%200.5626L9.35593%200.234733L9.74447%200.420933L10.0643%200.878267L10.0197%201.1738L9.82953%202.40827L9.45713%204.343L9.21427%205.63827H9.35593L9.51787%205.47633L10.1735%204.60613L11.2745%203.22993L11.7602%202.68353L12.3269%202.08047L12.6911%201.79307H13.3792L13.8852%202.54593L13.6585%203.32307L12.9502%204.2216L12.3633%204.98253L11.5214%206.11587L10.9952%207.02253L11.0438%207.0954L11.1693%207.0832L13.0716%206.67853L14.0997%206.49227L15.3261%206.2818L15.8806%206.54087L15.9413%206.80393L15.7227%207.34227L14.4114%207.66607L12.8733%207.97367L10.5823%208.51607L10.554%208.53633L10.5864%208.5768L11.6185%208.67393L12.0597%208.6982H13.1404L15.1521%208.848L15.6782%209.196L15.9939%209.62107L15.9413%209.94487L15.1318%2010.3577L14.0389%2010.0987L11.4889%209.49153L10.6147%209.27293H10.4933V9.3458L11.2219%2010.0582L12.5575%2011.2643L14.2292%2012.8186L14.3142%2013.2031L14.0997%2013.5067L13.873%2013.4743L12.4037%2012.3693L11.8371%2011.8715L10.554%2010.7908H10.469V10.9041L10.7645%2011.3372L12.3269%2013.6848L12.4078%2014.4053L12.2945%2014.64L11.8897%2014.7817L11.4445%2014.7007L10.5297%2013.4177L9.58667%2011.9727L8.82573%2010.6775L8.7326%2010.7301L8.28327%2015.5669L8.07287%2015.8138L7.58713%2016L7.1824%2015.6924L6.96787%2015.1945L7.1824%2014.211L7.44147%2012.9279L7.65193%2011.9079L7.84213%2010.641L7.95547%2010.2201L7.9474%2010.1917L7.85427%2010.2039L6.89907%2011.5153L5.446%2013.4784L4.29647%2014.7088L4.02127%2014.8181L3.54367%2014.5712L3.58813%2014.13L3.85533%2013.7374L5.446%2011.7136L6.40527%2010.4589L7.0246%209.7344L7.02047%209.62913H6.98407L2.7584%2012.3734L2.00553%2012.4705L1.68173%2012.1669L1.72227%2011.6691L1.87607%2011.5072L3.147%2010.6329L3.14293%2010.637Z'%20fill='%23D97757'/%3e%3c/g%3e%3cdefs%3e%3cclipPath%20id='clip0_0_236'%3e%3crect%20width='16'%20height='16'%20fill='white'/%3e%3c/clipPath%3e%3c/defs%3e%3c/svg%3e"
const ICON_SEND =
  "data:image/svg+xml,%3csvg%20width='15'%20height='15'%20viewBox='0%200%2015%2015'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='corner-down-left'%3e%3cpath%20id='Vector'%20d='M5.625%2012.5L2.5%209.375L5.625%206.25M2.5%209.375H10C10.663%209.375%2011.2989%209.11161%2011.7678%208.64277C12.2366%208.17393%2012.5%207.53804%2012.5%206.875V2.5'%20stroke='%23F5F5F7'%20stroke-width='1.3'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/g%3e%3c/svg%3e"
const ICON_POINTER =
  "data:image/svg+xml,%3csvg%20width='15.8771'%20height='21.5728'%20viewBox='0%200%2015.8771%2021.5728'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20id='Pointer'%20d='M0.625%201.33943V18.3394L5.225%2014.1394L8.225%2020.7394L11.225%2019.3394L8.325%2012.9394L14.225%2012.7394L0.625%201.33943Z'%20fill='%231D1D1F'%20stroke='white'%20stroke-width='1.25'/%3e%3c/svg%3e"
const ICON_CLAUDE_SM =
  "data:image/svg+xml,%3csvg%20width='14'%20height='14'%20viewBox='0%200%2014%2014'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cg%20id='claude%201'%20clip-path='url(%23clip0_0_235)'%3e%3cpath%20id='Vector'%20d='M2.75007%209.30737L5.50188%207.76323L5.54797%207.62866L5.50188%207.55428H5.36731L4.90688%207.52593L3.33445%207.48341L1.97091%207.42677L0.649892%207.35595L0.316983%207.28507L0.00530831%206.87429L0.0371583%206.66884L0.316983%206.48112L0.71715%206.51659L1.60259%206.57679L2.93067%206.66884L3.89398%206.72554L5.32128%206.87429H5.54797L5.57982%206.78218L5.50188%206.72554L5.44168%206.66884L4.06758%205.73743L2.58008%204.75283L1.80098%204.18617L1.37953%203.89929L1.16702%203.63014L1.07497%203.04226L1.45746%202.6208L1.97097%202.65621L2.10198%202.69162L2.62261%203.09178L3.73468%203.95243L5.18677%205.02203L5.39928%205.19907L5.48427%205.13887L5.49488%205.09641L5.39922%204.93698L4.60944%203.50974L3.76653%202.05765L3.39115%201.45565L3.29198%201.09433C3.25658%200.945583%203.23178%200.821683%203.23178%200.669375L3.66742%200.077875L3.90816%200L4.48898%200.0779333L4.7334%200.290383L5.0946%201.11562L5.67898%202.41541L6.58566%204.18267L6.85125%204.7068L6.99294%205.19202L7.04603%205.34077H7.13813V5.25577L7.21251%204.26061L7.35064%203.0387L7.48522%201.46621L7.53124%201.02352L7.75081%200.492275L8.18644%200.205392L8.52641%200.368317L8.80623%200.768483L8.76727%201.02707L8.60084%202.10723L8.27499%203.80012L8.06248%204.93348H8.18644L8.32813%204.79179L8.90184%204.03037L9.86516%202.82619L10.2902%202.34809L10.786%201.82041L11.1047%201.56893H11.7068L12.1496%202.22769L11.9512%202.90768L11.3314%203.6939L10.8179%204.35972L10.0812%205.35138L9.6208%206.14472L9.66333%206.20847L9.77311%206.1978L11.4377%205.84372L12.3372%205.68073L13.4103%205.49657L13.8955%205.72326L13.9486%205.95344L13.7574%206.42448L12.61%206.70781L11.2641%206.97696L9.25954%207.45156L9.23475%207.46929L9.2631%207.5047L10.1662%207.58969L10.5523%207.61092H11.4979L13.2581%207.742L13.7184%208.0465L13.9947%208.41843L13.9486%208.70176L13.2403%209.06302L12.2841%208.83633L10.0528%208.30509L9.28789%208.11382H9.18161V8.17757L9.81913%208.80092L10.9878%209.85629L12.4506%2011.2163L12.5249%2011.5527L12.3372%2011.8184L12.1389%2011.79L10.8533%2010.8232L10.3574%2010.3875L9.23475%209.44195H9.16038V9.54112L9.41891%209.92005L10.786%2011.9742L10.8568%2012.6046L10.7577%2012.81L10.4035%2012.934L10.0139%2012.8631L9.21352%2011.7405L8.38833%2010.4761L7.72252%209.34278L7.64103%209.38887L7.24786%2013.6211L7.06376%2013.8371L6.63874%2014L6.2846%2013.7309L6.09688%2013.2952L6.2846%2012.4346L6.51128%2011.3119L6.69544%2010.4194L6.86187%209.31087L6.96103%208.94256L6.95398%208.91777L6.87248%208.92838L6.03668%2010.0759L4.76525%2011.7936L3.75941%2012.8702L3.51861%2012.9659L3.10071%2012.7498L3.13962%2012.3637L3.37342%2012.0202L4.76525%2010.2494L5.60461%209.15157L6.14653%208.5176L6.14291%208.42549H6.11106L2.4136%2010.8267L1.75484%2010.9117L1.47152%2010.6461L1.50698%2010.2105L1.64156%2010.0688L2.75363%209.30382L2.75007%209.30737Z'%20fill='%23D97757'/%3e%3c/g%3e%3cdefs%3e%3cclipPath%20id='clip0_0_235'%3e%3crect%20width='14'%20height='14'%20fill='white'/%3e%3c/clipPath%3e%3c/defs%3e%3c/svg%3e"
const THUMB_INLINE_POSTER =
  'data:image/webp;base64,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'

const TOAST_FADE = 0.02
const WORDS_ENTER: [number, number] = [0.15, 0.24]
const WORDS_LEAVE: [number, number] = [0.38, 0.45]
const CHAT_ENTER: [number, number] = [0.17, 0.24]
const CAPTIONS_SPEC = { from: 0.16, each: 0.02, takes: 0.05 }

const CAPTION_APPS = [
  { name: 'Claude', icon: ICON_CLAUDE_LG },
  { name: 'ChatGPT', icon: ICON_CHATGPT },
  { name: 'Cursor', icon: ICON_CURSOR },
]

const AGENT_TURNS = [
  {
    prompt: 'Load Halo 07 with my nine campaign cards.',
    thumb: THUMB_INLINE_POSTER,
    tool: 'cadence / insert_scene',
    detail: 'Halo 07, 9 visuals',
    reply: 'Scene inserted: Halo 07, 20 s',
    toast: 'added a scene',
    outline: [0.216, 0.918, 0.54, 0.07] as const,
    at: [0.3, 0.955] as const,
  },
  {
    prompt: 'Append two extra camera beats.',
    thumb: '/pictures/3.webp',
    tool: 'cadence / insert_scene ×2',
    detail: 'Halo 03, Halo 04',
    reply: 'Inserted 2 beats — 41.9 s total',
    toast: 'added 2 beats',
    outline: [0.45, 0.918, 0.3062, 0.07] as const,
    at: [0.74, 0.96] as const,
  },
  {
    prompt: 'Link them with a snappy whip pan.',
    thumb: '/pictures/7.webp',
    tool: 'cadence / tune_scene',
    detail: 'Whip pan cut, 0.6 s',
    reply: 'Both cuts updated to Whip',
    toast: '2 scene cuts',
    outline: [0.772, 0.48, 0.0745, 0.099] as const,
    at: [0.82, 0.55] as const,
  },
  {
    prompt: 'Sync my ambient track underneath.',
    thumb: '/pictures/5.webp',
    tool: 'cadence / attach_audio',
    detail: 'ambient.mp3, 0:00–0:24',
    reply: 'Attached ambient.mp3',
    toast: 'attached audio',
    outline: [0.216, 0.942, 0.2995, 0.045] as const,
    at: [0.42, 0.965] as const,
  },
]

const smoothstep = (x: number) => x * x * (3 - 2 * x)
const px = (n: number) => `${n.toFixed(2)}px`

const categories = useStoryCategories()
const isCompact = useMediaQuery('(width <= 768px), (width <= 1024px) and (height < 948px)')

const root = ref<HTMLElement | null>(null)
const composition = ref<HTMLElement | null>(null)
const words = ref<HTMLElement | null>(null)
const talk = ref<HTMLElement | null>(null)
const chat = ref<HTMLElement | null>(null)
const captions = ref<HTMLElement | null>(null)
const turns = ref<HTMLElement | null>(null)
const toasts = ref<HTMLElement | null>(null)
const outlines = ref<HTMLElement | null>(null)
const hand = ref<HTMLElement | null>(null)
const caret = ref<HTMLElement | null>(null)

const agentP = computed(() => agentsProgress(categories.value.heights ?? 0))
const devP = computed(() => devicesProgress(categories.value.heights ?? 0))

useReveal(words, () => linearBand(agentP.value, WORDS_ENTER) * (1 - linearBand(agentP.value, WORDS_LEAVE)))
useMarqueePause(caret, () => agentP.value > 0 && linearBand(devP.value, DEVICES_SPEC.clear) < 1 && linearBand(agentP.value, CHAT_ENTER) > 0)

const typedPrompt = computed(() => {
  const p = agentP.value
  const activeIdx = PANEL_SPEC.agents.turns.findLastIndex((t) => p >= t.types[0])
  const turn = PANEL_SPEC.agents.turns[activeIdx]
  if (!turn || p >= turn.sends[0]) return ''
  const prompt = AGENT_TURNS[activeIdx]!.prompt
  return prompt.slice(0, Math.round(linearBand(p, turn.types) * prompt.length))
})

const measured: AgentsRects = {
  panel: { left: 0, top: 0, width: 0, height: 0 },
  frame: { left: 0, top: 0, width: 0, height: 0 },
  shot: { left: 0, top: 0, width: 0, height: 0 },
  picture: { left: 0, top: 0, width: 0, height: 0 },
}
const compSize = { width: 0, height: 0 }
let handWidth = 0

useResizeObserver(hand, () => {
  handWidth = hand.value?.offsetWidth ?? 0
})

const cssCache = new Map<HTMLElement, string>()
const applyCss = (el: HTMLElement | null, css: string) => {
  if (el && cssCache.get(el) !== css) {
    cssCache.set(el, css)
    el.style.cssText = css
  }
}
const qAll = (parent: HTMLElement | null, selector: string) =>
  Array.from(parent?.querySelectorAll<HTMLElement>(selector) ?? [])

const syncHands = (p: number) => {
  const turnSpecs = PANEL_SPEC.agents.turns
  if (!compSize.width || p < PANEL_SPEC.agents.opens[0]) {
    applyCss(hand.value, 'visibility:hidden;')
    for (const el of [...qAll(toasts.value, '.agents__toast'), ...qAll(outlines.value, '.agents__outline')]) {
      applyCss(el, 'opacity:0;')
    }
    return
  }

  const layout = evaluateEditorLayout(compSize, measured.panel, 1, stepAtAgentTime(p), measured)
  const shotBox = layout.shot
  const stageBox = layout.stage

  const activeVis = turnSpecs.map((spec, idx) => {
    const nextSend = turnSpecs[idx + 1]?.sends[0] ?? 2
    return smoothstep(linearBand(p, [spec.changes[0], spec.changes[0] + TOAST_FADE])) *
      (1 - smoothstep(linearBand(p, [nextSend - TOAST_FADE, nextSend])))
  })

  for (const [idx, el] of qAll(toasts.value, '.agents__toast').entries()) {
    const op = activeVis[idx]!
    applyCss(
      el,
      `left:${px(stageBox.left + stageBox.width / 2)};top:${px(stageBox.top + stageBox.height * 0.95)};opacity:${op.toFixed(3)};--pop:${(0.8 + 0.2 * op).toFixed(4)};`
    )
  }

  for (const [idx, el] of qAll(outlines.value, '.agents__outline').entries()) {
    const [ox, oy, ow, oh] = AGENT_TURNS[idx]!.outline
    applyCss(
      el,
      `left:${px(shotBox.left + ox * shotBox.width)};top:${px(shotBox.top + oy * shotBox.height)};width:${px(ow * shotBox.width)};height:${px(oh * shotBox.height)};opacity:${activeVis[idx]!.toFixed(3)};`
    )
  }

  let [hx, hy] = AGENT_TURNS[0]!.at
  for (const [idx, spec] of turnSpecs.entries()) {
    const k = idx ? smoothstep(linearBand(p, spec.changes)) : 1
    hx += (AGENT_TURNS[idx]!.at[0] - hx) * k
    hy += (AGENT_TURNS[idx]!.at[1] - hy) * k
  }
  const handOp = smoothstep(linearBand(p, [turnSpecs[0].changes[0], turnSpecs[0].changes[0] + TOAST_FADE]))
  const leftPx = shotBox.left + hx * shotBox.width
  const flip = Math.min(1, Math.max(0, (leftPx + handWidth - compSize.width + 8) / 30))
  applyCss(
    hand.value,
    `left:${px(leftPx)};top:${px(shotBox.top + hy * shotBox.height)};opacity:${handOp.toFixed(3)};--flip:${flip.toFixed(3)};`
  )
}

const syncAll = () => {
  const p = agentP.value
  const open = smoothstep(linearBand(p, PANEL_SPEC.agents.grow))
  const late = smoothstep(linearBand(p, PANEL_SPEC.agents.opens))
  const clear = smoothstep(linearBand(devP.value, DEVICES_SPEC.clear))
  const visible = p > 0 && clear < 1

  applyCss(
    root.value,
    `visibility:${visible ? 'visible' : 'hidden'};--open:${open.toFixed(4)};--late:${late.toFixed(4)};${
      clear > 0 && visible ? `opacity:${(1 - clear).toFixed(4)};` : ''
    }`
  )
  applyCss(talk.value, clear > 0 && visible ? `transform:scale(${(1 + 0.04 * clear).toFixed(4)});` : '')

  const come = smoothstep(linearBand(p, CHAT_ENTER))
  applyCss(chat.value, `opacity:${come.toFixed(3)};--come:${come.toFixed(4)};`)

  const wordsGone = smoothstep(linearBand(p, WORDS_LEAVE))
  for (const [idx, el] of qAll(captions.value, '.agents__caption').entries()) {
    const start = CAPTIONS_SPEC.from + idx * CAPTIONS_SPEC.each
    const enter = smoothstep(linearBand(p, [start, start + CAPTIONS_SPEC.takes]))
    const op = enter * (1 - (idx === 0 ? late : wordsGone))
    applyCss(el, `opacity:${op.toFixed(3)};--pop:${(0.6 + 0.4 * enter).toFixed(4)};`)
  }

  const sends = PANEL_SPEC.agents.turns.map((t) => smoothstep(linearBand(p, t.sends)))
  const totalSends = sends.reduce((a, b) => a + b, 0)
  const capSlots = isCompact.value ? 1 : 2
  const gone = Math.max(0, totalSends - capSlots)
  applyCss(turns.value, `--gone:${gone.toFixed(4)};`)

  for (const [idx, el] of qAll(turns.value, '.agents__turn').entries()) {
    const slot = idx - gone
    const older = Math.min(1, Math.max(0, totalSends - (idx + 1)))
    const op = Math.min(1, Math.max(0, 1 + slot * 2)) * (1 - 0.55 * older)
    const reply = smoothstep(linearBand(p, PANEL_SPEC.agents.turns[idx]!.replies))
    applyCss(
      el,
      `opacity:${op.toFixed(3)};--slot:${slot.toFixed(4)};--older:${older.toFixed(4)};--said:${sends[idx]!.toFixed(4)};--reply:${reply.toFixed(4)};`
    )
  }

  syncHands(p)
}

const measureComposition = () => {
  const compEl = composition.value
  if (!compEl || !root.value) return
  const base = compEl.getBoundingClientRect()
  compSize.width = base.width
  compSize.height = root.value.clientHeight
  for (const key of ['panel', 'frame', 'shot', 'picture'] as const) {
    const r = compEl.querySelector(`[data-story="agents-${key}"]`)?.getBoundingClientRect()
    if (r) {
      measured[key] = { left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height }
    }
  }
  syncAll()
}

useResizeObserver(root, measureComposition)
watch([agentP, devP, isCompact], syncAll)
onMounted(measureComposition)
</script>

<template>
  <section id="mcp" ref="root" class="agents" aria-labelledby="agents-title">
    <div ref="composition" class="agents__frame" data-tall>
      <div class="agents__panel" data-story="agents-panel" aria-hidden="true" />
      <div class="agents__grown" data-story="agents-frame" aria-hidden="true" />
      <div class="agents__shot" data-story="agents-shot" aria-hidden="true" />
      <div class="agents__picture" data-story="agents-picture" aria-hidden="true" />

      <div ref="talk" class="agents__talk">
        <div ref="words" class="agents__words">
          <h2 id="agents-title" class="agents__title" data-reveal="heading">
            Orchestrate your stage over<br>
            <span class="agents__title-arrow" aria-hidden="true">→ </span>MCP
          </h2>
          <p class="agents__text agents__text--first" data-reveal="text">
            Wire an AI assistant straight into the canvas so beats, cuts, and timing evolve live under your direction
          </p>
          <p class="agents__text agents__text--second" data-reveal="text">
            Supply the visuals, the pacing, and the creative brief.
          </p>
        </div>

        <div ref="captions" class="agents__captions" aria-hidden="true">
          <span
            v-for="(app, idx) in CAPTION_APPS"
            :key="app.name"
            :class="['agents__caption', `agents__caption--${idx}`]"
          >
            <img class="agents__icon" :src="app.icon" alt="">{{ app.name }}
          </span>
        </div>

        <div ref="chat" class="agents__chat" aria-hidden="true">
          <div class="agents__head">
            <LogoMark :size="22" />
            <span class="agents__label">cadence</span>
            <span class="agents__label agents__label--times">×</span>
            <img class="agents__agent" :src="ICON_CLAUDE_MD" alt="">
            <span class="agents__label">Claude</span>
            <span class="agents__label agents__label--state">Connected</span>
          </div>

          <div ref="turns" class="agents__body">
            <div class="agents__history">
              <span class="agents__line" />
              <span class="agents__line agents__line--short" />
            </div>

            <div v-for="item in AGENT_TURNS" :key="item.prompt" class="agents__turn">
              <span class="agents__message">{{ item.prompt }}</span>
              <div class="agents__tool">
                <img class="agents__thumb" :src="item.thumb" alt="">
                <span class="agents__call">{{ item.tool }}</span>
                <span class="agents__detail">{{ item.detail }}</span>
              </div>
              <span class="agents__answer">{{ item.reply }}</span>
            </div>
          </div>

          <div class="agents__input">
            <span v-if="typedPrompt" class="agents__typed"><span>{{ typedPrompt }}</span></span>
            <span ref="caret" class="agents__caret" />
            <span v-if="!typedPrompt" class="agents__placeholder">Describe an edit…</span>
            <span class="agents__send">
              <img class="agents__arrow" :src="ICON_SEND" alt="">
            </span>
          </div>
        </div>
      </div>

      <div ref="toasts" aria-hidden="true">
        <span v-for="item in AGENT_TURNS" :key="item.toast" class="agents__toast">
          <span>Claude updated “Studio Reel”: {{ item.toast }}</span>
          <span class="agents__undo">Undo</span>
        </span>
      </div>

      <div ref="outlines" aria-hidden="true">
        <span v-for="item in AGENT_TURNS" :key="item.toast" class="agents__outline" />
      </div>

      <div ref="hand" class="agents__hand" aria-hidden="true">
        <img class="agents__pointer" :src="ICON_POINTER" alt="">
        <span class="agents__tag">
          <img class="agents__mark" :src="ICON_CLAUDE_SM" alt="">Claude
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.agents {
  --open: 0;
  --late: 0;
  height: 100svh;
  position: relative;
  overflow: hidden;
}

.agents__frame {
  --height: clamp(39.25rem, 100svh, 48rem);
  --chat-top: calc(var(--height) - 9.875rem);
  --chat-height: 8.625rem;
  --chat-top-open: min(22.625rem, var(--height) - 22.4375rem);
  --chat-height-open: 21.1875rem;
  --chat-top-late: min(7.125rem, var(--height) - 35rem);
  --chat-height-late: 33.75rem;
  --chat-width: 21.25rem;
  --chat-width-late: 21.25rem;
  --history-top: 84;
  --body-top: 59;
  --turn-top: 140;
  --rise: 12.5rem;
  --claude-x: 13.1875rem;
  --claude-y: calc(var(--chat-top-open) - 2.875rem);
  --grown-top: min(16.5rem, var(--height) - 31.125rem);
  --picture-top: min(7.125rem, var(--height) - 36.4063rem);
  will-change: transform;
  top: max(0px, 50% - var(--height) / 2);
  height: var(--height);
  position: absolute;
  left: 0;
  right: 0;
}

@media (width <= 1024px) {
  .agents__frame {
    --height: clamp(39rem, 100svh, 70rem);
    --win: max(var(--height) - 100svh, (var(--height) - 100svh) / 2);
    --room: min(100svh, 70rem);
    --band: calc(var(--win) + (100svh - var(--room)) / 2);
    --squeeze: min(70rem - var(--room), 3.5625rem);
    --gap-top: calc(3rem - var(--squeeze) * 24 / 57);
    --gap-mid: calc(2.04688rem - var(--squeeze) * 8.75 / 57);
    --chat-late: clamp(20.25rem, (var(--room) - 4.5rem) / 2, 31.875rem);
    --picture-height: min(30.0781rem, var(--room) - 2 * var(--gap-top) - var(--gap-mid) - var(--chat-late));
    --picture-top: calc(var(--band) + var(--gap-top));
    --chat-top: calc(var(--height) - 11.625rem);
    --chat-top-open: min(45.8125rem, var(--height) - 24.1875rem);
    --chat-top-late: calc(var(--picture-top) + var(--picture-height) + var(--gap-mid));
    --chat-height-late: var(--chat-late);
    --chat-width-late: min(48.125rem, 100% - 2 * var(--layout-margin));
    --claude-x: 11.1875rem;
  }
}

@media (width <= 1024px) and (height < 948px) {
  .agents__frame {
    --history-top: 49;
    --turn-top: 105;
  }
}

@media (width <= 768px) {
  .agents__frame {
    --wide: calc(100vw - var(--layout-margin) * 2);
    --height: calc(var(--chat-top) + 9.875rem);
    --full: calc(var(--wide) / 1.6 + 27.5rem);
    --room: min(100svh, var(--full));
    --squeeze: min(var(--full) - var(--room), 3.25rem);
    --gap-top: calc(2rem - var(--squeeze) * 16 / 52);
    --gap-mid: calc(3.75rem - var(--squeeze) * 36 / 52);
    --chat-late: 20.25rem;
    --picture-height: min(var(--wide) / 1.6, var(--room) - var(--gap-top) - var(--gap-mid) - var(--chat-late) - 1.5rem);
    --chat-top: calc(25.3125rem + var(--wide) * 698 / 755);
    --chat-height: 8.625rem;
    --chat-top-open: calc((var(--chat-top) + var(--chat-top-late)) / 2);
    --chat-height-open: calc((var(--chat-height) + var(--chat-height-late)) / 2);
    --history-top: 49;
    --turn-top: 105;
    --rise: 13.75rem;
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__frame {
    --gap: clamp(1rem, (100svh - 20.25rem) / 2, 1.5rem);
    --room: 100svh;
    --chat-width-late: clamp(17.5rem, (100vw - 2 * var(--layout-margin) - var(--gap)) / 2, 21.25rem);
    --chat-height-late: calc(100svh - var(--gap) * 2);
    --chat-top-late: calc(var(--band) + var(--gap));
    --picture-height: min(100svh - 2 * var(--gap) - 2.75rem, (100vw - 2 * var(--layout-margin) - var(--chat-width-late) - var(--gap)) / 1.6);
    --picture-top: calc(var(--band) + var(--gap));
  }
}

.agents__panel {
  top: 25.875rem;
  right: var(--layout-margin);
  aspect-ratio: 755 / 698;
  visibility: hidden;
  width: 33.4375rem;
  position: absolute;
}

@media (width <= 1024px) {
  .agents__panel {
    width: 32.5rem;
    top: 29.875rem;
    left: 26.25rem;
    right: auto;
  }
}

@media (width <= 768px) {
  .agents__panel {
    top: 24.125rem;
    left: var(--layout-margin);
    width: calc(100% - var(--layout-margin) * 2);
  }
}

.agents__grown {
  top: var(--grown-top);
  right: var(--layout-margin);
  visibility: hidden;
  width: 43.8125rem;
  height: 29.875rem;
  position: absolute;
}

@media (width <= 1024px) {
  .agents__grown {
    top: calc(var(--band) + var(--room) * 250 / 1120);
    left: calc(50% + var(--room) * 65 / 1120);
    width: calc(var(--room) * 640 / 1120);
    height: calc(var(--room) * 436 / 1120);
    right: auto;
    transform: translate(-50%);
  }
}

@media (width <= 768px) {
  .agents__grown {
    top: var(--picture-top);
    width: calc(var(--picture-height) * 1.6);
    height: var(--picture-height);
    left: 50%;
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__grown {
    top: var(--picture-top);
    left: auto;
    right: var(--layout-margin);
    width: calc(var(--picture-height) * 1.6);
    height: var(--picture-height);
    transform: none;
  }
}

.agents__shot {
  top: calc(var(--grown-top) + 1.75375rem);
  right: calc(var(--layout-margin) + 0.8125rem);
  aspect-ratio: 1440 / 900;
  visibility: hidden;
  width: 42.1875rem;
  position: absolute;
}

@media (width <= 1024px) {
  .agents__shot {
    top: calc(var(--band) + var(--room) * 275.5 / 1120);
    left: calc(50% + var(--room) * 65 / 1120);
    width: calc(var(--room) * 616 / 1120);
    right: auto;
    transform: translate(-50%);
  }
}

@media (width <= 768px) {
  .agents__shot {
    top: var(--picture-top);
    width: calc(var(--picture-height) * 1.6);
    left: 50%;
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__shot {
    top: var(--picture-top);
    left: auto;
    right: var(--layout-margin);
    width: calc(var(--picture-height) * 1.6);
    transform: none;
  }
}

.agents__picture {
  top: var(--picture-top);
  right: var(--layout-margin);
  aspect-ratio: 1736 / 1085;
  visibility: hidden;
  width: 54.25rem;
  position: absolute;
}

@media (width <= 1024px) {
  .agents__picture {
    top: var(--picture-top);
    width: calc(var(--picture-height) * 1736 / 1085);
    left: 50%;
    right: auto;
    transform: translate(-50%);
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__picture {
    left: auto;
    right: var(--layout-margin);
    transform: none;
  }
}

.agents__talk,
.agents__words {
  position: absolute;
  inset: 0;
}

.agents__words {
  transform: translateY(calc(var(--open) * var(--rise) * -1));
}

.agents__title {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  top: 2rem;
  left: var(--layout-margin);
  width: 48.5625rem;
  color: var(--fg);
  margin: 0;
  position: absolute;
}

@media (width <= 1024px) {
  .agents__title {
    font-size: var(--font-size-tablet-h1);
    width: 48.125rem;
    top: 3rem;
  }
}

@media (width <= 640px) {
  .agents__title {
    font-size: var(--font-size-mobile-h1);
  }
}

@media (width <= 768px) {
  .agents__title {
    width: 22.375rem;
    font-size: var(--font-size-mobile-h1);
    top: 2rem;
  }
  .agents__title-arrow {
    display: none;
  }
}

.agents__text {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  color: var(--fg);
  margin: 0;
  position: absolute;
}

.agents__text--first {
  width: 16rem;
  top: 18.25rem;
  left: 52.5625rem;
}

@media (width <= 1024px) {
  .agents__text--first {
    top: 19.5rem;
    left: auto;
    right: var(--layout-margin);
  }
}

@media (width <= 768px) {
  .agents__text--first {
    top: 15.75rem;
    left: var(--layout-margin);
    width: 13.75rem;
    right: auto;
  }
}

.agents__text--second {
  width: 12.625rem;
  top: 22.375rem;
  left: 66.5625rem;
}

@media (width <= 1024px) {
  .agents__text--second {
    top: 23.625rem;
    left: auto;
    right: var(--layout-margin);
  }
}

@media (width <= 768px) {
  .agents__text--second {
    top: 19.875rem;
    left: var(--layout-margin);
    width: 13.75rem;
    right: auto;
  }
}

.agents__captions {
  position: absolute;
  inset: 0;
}

@media (width <= 1024px) {
  .agents__captions {
    display: none;
  }
}

.agents__caption {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-label);
  --bob: 0.3125rem;
  --pop: 0.6;
  --x: 0px;
  --y: 0px;
  --x0: var(--x);
  --y0: var(--y);
  --turn: 0deg;
  top: var(--y0);
  left: var(--x0);
  align-items: center;
  gap: var(--space-8);
  padding: var(--space-12) var(--space-20);
  border-radius: var(--radius-pill);
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  color: var(--fg);
  white-space: nowrap;
  opacity: 0;
  transform: translate(calc(var(--x) - var(--x0)), calc(var(--y) - var(--y0))) translate(-50%, -50%) translateY(calc(var(--open) * var(--rise) * -1)) rotate(var(--turn)) scale(var(--pop));
  animation: 2.8s ease-in-out infinite alternate agents-bob;
  display: flex;
  position: absolute;
}

@media (prefers-reduced-motion: reduce) {
  .agents__caption {
    animation: none;
  }
}

@keyframes agents-bob {
  0% {
    translate: 0 calc(var(--bob) * -1);
  }
  to {
    translate: 0 var(--bob);
  }
}

.agents__caption--0 {
  --bob: calc(0.3125rem * (1 - var(--open, 0)));
  --x0: 7.92875rem;
  --y0: 23.2013rem;
  --x: calc(var(--x0) + (var(--claude-x) - var(--x0)) * var(--open));
  --y: calc(var(--y0) + (var(--claude-y) - var(--y0) + var(--rise)) * var(--open));
  --turn: calc(-5deg * (1 - var(--open)));
}

@media (width <= 1024px) {
  .agents__caption--0 {
    --x0: 5.92875rem;
    --y0: 21.4513rem;
  }
}

.agents__caption--1 {
  --x: 22.2113rem;
  --y: 26.1594rem;
  --turn: 3deg;
  animation-duration: 3.3s;
  animation-delay: -1.2s;
}

@media (width <= 1024px) {
  .agents__caption--1 {
    --x: 16.6038rem;
    --y: 23.7219rem;
  }
}

.agents__caption--2 {
  --x: 36.2713rem;
  --y: 23.1894rem;
  --turn: -2deg;
  animation-duration: 3s;
  animation-delay: -2.1s;
}

@media (width <= 1024px) {
  .agents__caption--2 {
    --x: 26.2063rem;
    --y: 20.8769rem;
  }
}

.agents__icon {
  width: auto;
  height: 1.5rem;
}

.agents__chat {
  will-change: transform;
  --come: 0;
  top: calc(var(--chat-top) + (var(--chat-top-open) - var(--chat-top)) * var(--open) + (var(--chat-top-late) - var(--chat-top-open)) * var(--late));
  left: var(--layout-margin);
  width: calc(var(--chat-width) + (var(--chat-width-late) - var(--chat-width)) * var(--late));
  height: calc(var(--chat-height) + (var(--chat-height-open) - var(--chat-height)) * var(--open) + (var(--chat-height-late) - var(--chat-height-open)) * var(--late));
  border: var(--border-hairline) solid var(--hairline);
  border-radius: var(--radius-xl);
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  opacity: 0;
  transform: translateY(calc((1 - var(--come)) * 2.5rem));
  position: absolute;
  overflow: hidden;
}

@media (width <= 768px) {
  .agents__chat {
    width: calc(100% - var(--layout-margin) * 2);
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__chat {
    width: calc(var(--chat-width) + (var(--chat-width-late) - var(--chat-width)) * var(--late));
  }
}

@media (width <= 768px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__chat {
    --chat-width: calc(100% - var(--layout-margin) * 2);
  }
}

.agents__head {
  will-change: transform;
  border-bottom: var(--border-hairline) solid var(--hairline);
  align-items: center;
  gap: 0.375rem;
  height: 3.6875rem;
  padding: 0 1.125rem;
  display: flex;
}

.agents__label {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
  white-space: nowrap;
}

.agents__label--times {
  opacity: 0.4;
}

.agents__label--state {
  opacity: 0.45;
  margin-left: auto;
}

.agents__agent {
  width: 1rem;
  height: 1rem;
}

.agents__input {
  will-change: transform;
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  align-items: center;
  gap: var(--space-8);
  height: 3rem;
  padding: 0 2.875rem 0 var(--space-16);
  border: var(--border-hairline) solid var(--fg);
  border-radius: var(--radius-l);
  color: var(--fg);
  display: flex;
  position: absolute;
  bottom: 1rem;
  left: 1rem;
  right: 1rem;
}

.agents__typed {
  white-space: nowrap;
  flex: 0 auto;
  justify-content: flex-end;
  min-width: 0;
  display: flex;
  overflow: hidden;
}

.agents__caret {
  background: var(--fg);
  flex: none;
  width: 0.125rem;
  height: 1.375rem;
  animation: 1.06s step-end infinite agents-blink;
}

@media (prefers-reduced-motion: reduce) {
  .agents__caret {
    animation: none;
  }
}

@keyframes agents-blink {
  50% {
    opacity: 0;
  }
}

.agents__placeholder {
  opacity: 0.4;
  white-space: nowrap;
}

.agents__send {
  border-radius: var(--radius-pill);
  background: var(--fg);
  justify-content: center;
  align-items: center;
  width: 1.875rem;
  height: 1.875rem;
  display: flex;
  position: absolute;
  top: 50%;
  right: 0.5rem;
  transform: translateY(-50%);
}

.agents__arrow {
  width: 0.9375rem;
  height: 0.9375rem;
}

.agents__history {
  will-change: transform;
  top: calc(var(--turn-at) - (var(--turn-top) - var(--history-top)) * 0.0625rem);
  gap: var(--space-8);
  opacity: var(--late);
  transform: translateY(calc(var(--gone, 0) * -5.75rem));
  flex-direction: column;
  display: flex;
  position: absolute;
  left: 1.125rem;
}

.agents__line {
  border-radius: var(--radius-pill);
  background: var(--hairline);
  width: 11.875rem;
  height: 0.625rem;
  display: block;
}

.agents__line--short {
  width: 8.125rem;
}

.agents__body {
  --tool-at: 56;
  --answer-at: 118;
  --turn-at: min((var(--turn-top) - var(--body-top)) * 0.0625rem, var(--chat-height-late) - (var(--body-top) + var(--answer-at)) * 0.0625rem - 5.6875rem);
  top: calc(var(--body-top) * 0.0625rem);
  position: absolute;
  bottom: 4.5rem;
  left: 0;
  right: 0;
  overflow: hidden;
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) and (height < 300px) {
  .agents__body {
    --tool-at: 50;
    --answer-at: 102;
  }
}

.agents__turn {
  will-change: transform;
  --slot: 0;
  --older: 0;
  --said: 0;
  --reply: 0;
  top: calc(var(--turn-at) + var(--slot) * 5.75rem);
  opacity: 0;
  height: 8.75rem;
  position: absolute;
  left: 1.125rem;
  right: 1.125rem;
}

.agents__message {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  padding: var(--space-10) var(--space-14);
  border-radius: var(--radius-pill);
  background: var(--fg);
  color: var(--on-fg);
  white-space: nowrap;
  opacity: var(--said);
  transform: translateY(calc((1 - var(--said)) * 2.5rem));
  position: absolute;
  top: 0;
  right: 0;
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) and (height < 300px) {
  .agents__message {
    padding-top: var(--space-8);
    padding-bottom: var(--space-8);
  }
}

@media (width <= 1024px) and (aspect-ratio > 1) and (height < 620px) {
  .agents__message {
    border-radius: var(--radius-l);
    white-space: normal;
    max-width: 100%;
  }
}

.agents__tool {
  top: calc(var(--tool-at) * 0.0625rem);
  opacity: calc(var(--reply) * (1 - var(--older)));
  right: 0;
}

.agents__thumb,
.agents__tool {
  height: 2.75rem;
  position: absolute;
  left: 0;
}

.agents__thumb {
  border-radius: var(--radius-s);
  -o-object-fit: cover;
  object-fit: cover;
  width: 2.75rem;
  top: 0;
}

.agents__call {
  opacity: 0.5;
  top: 0.25rem;
}

.agents__call,
.agents__detail {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
  white-space: nowrap;
  position: absolute;
  left: 3.375rem;
}

.agents__detail {
  opacity: 0.35;
  top: 1.5rem;
}

.agents__answer {
  top: calc((var(--answer-at) + (47 - var(--answer-at)) * var(--older)) * 0.0625rem);
  opacity: var(--reply);
  left: 0;
}

.agents__answer,
.agents__toast {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
  white-space: nowrap;
  position: absolute;
}

.agents__toast {
  will-change: transform;
  --pop: 0.8;
  align-items: center;
  gap: var(--space-14);
  padding: var(--space-8) var(--space-16);
  border-radius: var(--radius-pill);
  background: var(--on-fg);
  box-shadow: var(--shadow-caption);
  opacity: 0;
  transform: translate(-50%, -50%) scale(var(--pop));
  display: flex;
}

@media (width <= 768px) {
  .agents__toast {
    border-radius: var(--radius-l);
    white-space: normal;
    width: max-content;
    max-width: 19.375rem;
  }
}

.agents__undo {
  opacity: 0.45;
  flex: none;
}

.agents__outline {
  border: 0.09375rem dashed var(--fg);
  border-radius: var(--radius-xs);
}

.agents__hand,
.agents__outline {
  will-change: transform;
  opacity: 0;
  position: absolute;
}

.agents__hand {
  --flip: 0;
  width: 6.1875rem;
  height: 2.6875rem;
}

.agents__pointer {
  width: 0.9925rem;
  height: 1.34813rem;
  position: absolute;
  top: 0;
  left: 0;
}

.agents__tag {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  align-items: center;
  gap: var(--space-6);
  padding: var(--space-4) var(--space-10) var(--space-4) var(--space-8);
  border-radius: var(--radius-pill);
  background: var(--fg);
  color: var(--on-fg);
  white-space: nowrap;
  transform: translateX(calc(var(--flip) * (-100% - 1.75rem)));
  display: flex;
  position: absolute;
  top: 1.125rem;
  left: 0.875rem;
}

.agents__mark {
  width: 0.875rem;
  height: 0.875rem;
}
</style>
